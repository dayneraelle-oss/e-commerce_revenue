import {raw,Router,type Request} from 'express';
import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {audit,conflict,db,id,meta,missing,page,paging,param,Problem,serial,text} from '../core';
import {actor,guard} from '../middleware/auth';
import {operationsPrefix} from '../services/order-notifications';

const limit=4*1024*1024;
const files={
  'application/pdf':{ext:'pdf',signature:Buffer.from('%PDF-')},
  'image/jpeg':{ext:'jpg',signature:Buffer.from([255,216,255])},
  'image/png':{ext:'png',signature:Buffer.from([137,80,78,71,13,10,26,10])},
};
type Media=keyof typeof files;
const registry=z.enum(['DTI','SEC','CDA','OTHER']);
const messageText=z.string().trim().min(1).max(2000);
const summary={id:true,businessName:true,registry:true,status:true,reviewerId:true,createdAt:true} as const;
const details={...summary,registrationNumber:true,decisionNote:true,decidedAt:true,
  seller:{select:{name:true}},reviewer:{select:{name:true}}} as const;
const message={id:true,senderId:true,body:true,mediaType:true,createdAt:true} as const;
const participant=(req:Request):Prisma.BusinessVerificationWhereInput=>
  req.identity!.role==='SELLER'?{sellerId:actor(req)}:{reviewerId:actor(req)};
const notify=(tx:Prisma.TransactionClient,verificationId:string,userId:string,title:string,forAdmin=false)=>
  tx.notification.create({data:{verificationId,userId,title:forAdmin?operationsPrefix+title:title,forSeller:true}});

export const verifications=Router();
verifications.use(guard('SELLER','ADMIN'));
verifications.get('/',async(req,res)=>{
  const q=page.extend({scope:z.enum(['mine','queue','assigned']).default('mine')}).parse(req.query);
  if(q.scope==='assigned'&&req.identity!.role!=='SUPER_ADMIN') throw new Problem(403,'FORBIDDEN','Permission denied');
  const where:Prisma.BusinessVerificationWhereInput=q.scope==='assigned'?{reviewerId:{not:null},status:'PENDING'}
    :q.scope==='queue'&&req.identity!.role!=='SELLER'?{reviewerId:null,status:'PENDING'}:participant(req);
  const [data,total]=await db.$transaction([
    db.businessVerification.findMany({where,select:summary,orderBy:[{createdAt:'desc'},{id:'desc'}],...paging(q)}),
    db.businessVerification.count({where}),
  ]);
  res.json({data,meta:meta(q,total)});
});
verifications.post('/',guard('SELLER'),async(req,res)=>{
  const body=z.object({businessName:text,registry,registrationNumber:z.string().trim().min(1).max(100)}).strict().parse(req.body);
  const sellerId=actor(req);
  const data=await serial(async tx=>{
    if(await tx.businessVerification.findFirst({where:{sellerId,status:{in:['PENDING','APPROVED']}},select:{id:true}})) conflict('You already have an open or approved application.');
    return tx.businessVerification.create({data:{sellerId,...body},select:summary});
  });
  res.status(201).json({data});
});
verifications.post('/:id/claim',guard('ADMIN'),async(req,res)=>{
  const verificationId=param(req),reviewerId=actor(req);
  await serial(async tx=>{
    const claimed=await tx.businessVerification.updateMany({where:{id:verificationId,reviewerId:null,status:'PENDING'},data:{reviewerId}});
    if(!claimed.count) missing();
    const application=await tx.businessVerification.findUniqueOrThrow({where:{id:verificationId},select:{sellerId:true}});
    await notify(tx,verificationId,application.sellerId,'An administrator has started your business verification');
    await audit(tx,reviewerId,'VERIFICATION_CLAIM','BusinessVerification',verificationId);
  });
  res.json({data:null});
});
verifications.post('/:id/release',guard('ADMIN'),async(req,res)=>{
  const verificationId=param(req),operator=actor(req);
  const {reason}=z.object({reason:messageText}).strict().parse(req.body);
  await serial(async tx=>{
    const where:Prisma.BusinessVerificationWhereInput={id:verificationId,status:'PENDING',reviewerId:req.identity!.role==='SUPER_ADMIN'?{not:null}:operator};
    const application=await tx.businessVerification.findFirst({where,select:{sellerId:true,reviewerId:true}});
    if(!application) missing();
    await tx.businessVerification.update({where:{id:verificationId},data:{reviewerId:null}});
    await notify(tx,verificationId,application.sellerId,'Your business verification is awaiting a new reviewer');
    await audit(tx,operator,'VERIFICATION_RELEASE','BusinessVerification',verificationId,{previousReviewerId:application.reviewerId,reason});
  });
  res.json({data:null});
});
verifications.get('/:id',async(req,res)=>{
  const data=await db.businessVerification.findFirst({where:{id:param(req),...participant(req)},select:{...details,
    messages:{select:message,orderBy:[{createdAt:'asc'},{id:'asc'}]},
  }});
  if(!data) missing();
  res.json({data});
});

async function append(req:Request,entry:{body:string}|{mediaType:Media;fileBytes:Uint8Array<ArrayBuffer>}){
  const verificationId=param(req),senderId=actor(req),seller=req.identity!.role==='SELLER';
  return serial(async tx=>{
    const thread=await tx.businessVerification.findFirst({where:{id:verificationId,...participant(req)},select:{sellerId:true,reviewerId:true,status:true}});
    if(!thread) missing();
    if(thread.status!=='PENDING') conflict('This review is closed.');
    if(await tx.verificationMessage.count({where:{verificationId}})>=500) conflict('This conversation has reached its message limit.');
    if('fileBytes' in entry&&await tx.verificationMessage.count({where:{verificationId,mediaType:{not:null}}})>=12) conflict('This conversation has reached its document limit.');
    const created=await tx.verificationMessage.create({data:{verificationId,senderId,...entry},select:message});
    const recipient=seller?thread.reviewerId:thread.sellerId;
    if(recipient) await notify(tx,verificationId,recipient,'New message about business verification',seller);
    return created;
  });
}

verifications.post('/:id/messages',async(req,res)=>{
  const {body}=z.object({body:messageText}).strict().parse(req.body);
  res.status(201).json({data:await append(req,{body})});
});
verifications.post('/:id/documents',async(req,_res,next)=>{
  const found=await db.businessVerification.findFirst({where:{id:param(req),...participant(req)},select:{id:true}});
  if(!found) missing();
  next();
},raw({type:Object.keys(files),limit,inflate:false}),async(req,res)=>{
  const mediaType=Object.keys(files).find(type=>req.is(type)) as Media|undefined;
  const fileBytes=req.body;
  if(!mediaType||!Buffer.isBuffer(fileBytes)||fileBytes.length<=files[mediaType].signature.length||!fileBytes.subarray(0,files[mediaType].signature.length).equals(files[mediaType].signature)){
    throw new Problem(415,'INVALID_DOCUMENT','Choose a PDF, JPEG, or PNG document (up to 4 MB).');
  }
  res.status(201).json({data:await append(req,{mediaType,fileBytes:new Uint8Array(fileBytes)})});
});
verifications.get('/:id/documents/:documentId',async(req,res)=>{
  const row=await db.verificationMessage.findFirst({where:{id:id.parse(req.params.documentId),verificationId:param(req),verification:participant(req),mediaType:{not:null}},select:{mediaType:true,fileBytes:true}});
  if(!row?.mediaType||!row.fileBytes) missing();
  const mediaType=row.mediaType as Media;
  res.set('Content-Disposition',`attachment; filename="verification-document.${files[mediaType].ext}"`).type(mediaType).send(Buffer.from(row.fileBytes));
});
verifications.post('/:id/decision',guard('ADMIN'),async(req,res)=>{
  const verificationId=param(req),reviewerId=actor(req);
  const {status,note}=z.object({status:z.enum(['APPROVED','REJECTED']),note:messageText}).strict().parse(req.body);
  await serial(async tx=>{
    const thread=await tx.businessVerification.findFirst({where:{id:verificationId,reviewerId},select:{status:true,sellerId:true}});
    if(!thread) missing();
    if(thread.status!=='PENDING') conflict('This review has already been decided.');
    const updated=await tx.businessVerification.updateMany({where:{id:verificationId,reviewerId,status:'PENDING'},data:{status,decisionNote:note,decidedAt:new Date()}});
    if(!updated.count) conflict('This review has already been decided.');
    await notify(tx,verificationId,thread.sellerId,status==='APPROVED'?'Your business verification was approved':'A decision is available for your business verification');
    await audit(tx,reviewerId,'VERIFICATION_DECISION','BusinessVerification',verificationId,{status});
  });
  res.json({data:null});
});

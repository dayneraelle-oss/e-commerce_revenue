import {Router,raw,type Request,type Response} from 'express';
import {rateLimit} from 'express-rate-limit';
import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {audit,conflict,db,id,meta,method,missing,money,orderInclude,page,paging,param,person,positiveMoney,serial,status,text,photoSelect,Problem} from '../core';
import {couponBody,couponValid} from '../services/vouchers';
import {actor,guard,isAdminRole} from '../middleware/auth';
import {businessSettings,canEnableSellerFulfillment,capture,checkoutKey,enableSellerFulfillment,refund,refundBody,transition} from '../services/commerce';
import {decideReturn,returnDecision} from '../services/returns';
import {normalizePhoto,photoLimit,photoTypes} from '../services/photos';
import {recordSellerPayout,sellerSettlement} from '../services/settlements';
import {labelShipment,manageShipment,shipmentAction,syncShipment} from '../services/courier';
import {importStatement,previewStatement,statementBody} from '../services/remittance-import';
import {invoiceBody,issueInvoice,issuerBody,voidInvoice} from '../services/invoices';
import {operationsHealth} from '../services/operations-health';
import {emailConfigured} from '../services/email';
import {business} from './business';
import {staffShipmentAction,updateSellerShipment} from '../services/seller-shipments';

export const admin=Router();
admin.use(guard('STAFF','ADMIN','SELLER'));
const staff=['products','categories','orders','inventory','business','expenses'];
admin.use((req,res,next)=>{
  const area=req.path.split('/')[1];
  if(req.identity?.role==='SELLER'){
    if(['products','inventory'].includes(area)) return next();
    throw new Problem(403,'FORBIDDEN','Seller access is limited to your products and inventory');
  }
  return staff.includes(area)?next():guard('ADMIN')(req,res,next);
});
admin.use('/business',business);
admin.get('/operations-health',async(_req,res)=>res.json({data:{
  alerts:await operationsHealth(),
  services:{passwordRecovery:emailConfigured('recovery'),orderEmail:emailConfigured('order'),courier:!!(process.env.COD_COURIER_URL?.trim()&&process.env.COD_COURIER_TOKEN?.trim()),externalMonitor:(process.env.OPERATIONS_MONITOR_TOKEN?.trim().length??0)>=32},
}}));
const sellerScope=(req:Request)=>req.identity?.role==='SELLER'?{sellerId:actor(req)}:{};
function enforceOwnerPermission(req:Request,sellerId:string|null|undefined){if(sellerId!==undefined&&!isAdminRole(req.identity?.role)) throw new Problem(403,'FORBIDDEN','Only administrators can assign product ownership');}
async function checkSeller(tx:Prisma.TransactionClient,sellerId:string|null|undefined){if(sellerId&&!await tx.user.findFirst({where:{id:sellerId,role:'SELLER',active:true}})) conflict('Choose an active seller');}
async function findManagedProduct(tx:Prisma.TransactionClient,req:Request){
  const product=await tx.product.findFirst({where:{id:param(req),...sellerScope(req)}});if(!product) missing();return product;
}
const httpsMediaUrl=(kind:'image'|'video')=>z.string().trim().max(2048).refine(v=>{
  try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}
},`Use an HTTPS ${kind} URL without credentials`);
export const productBody=z.object({name:text,sku:text.transform(x=>x.toUpperCase()),description:z.string().trim().max(4000).default(''),categoryId:id,price:money,cost:money,imageUrl:httpsMediaUrl('image').nullable().default(null),videoUrl:httpsMediaUrl('video').nullable().optional(),active:z.boolean().default(true)}).strict();
const catalogInput=productBody.extend({sellerId:id.nullable().optional()});
const sellerCatalogInput=catalogInput.omit({cost:true,imageUrl:true});
const categoryBody=z.object({name:text,active:z.boolean().default(true)}).strict();
const expenseBody=z.object({category:text,amount:positiveMoney,description:text,incurredAt:z.string().datetime({offset:true}).transform(s=>new Date(s))}).strict();
const contains=(v:string)=>({contains:v,mode:'insensitive' as const});
const activeFilter=z.enum(['true','false']).transform(v=>v==='true').optional();
async function list<T>(res:Response,q:z.infer<typeof page>, rows:Prisma.PrismaPromise<T[]>,count:Prisma.PrismaPromise<number>){
  const [data,total]=await db.$transaction([rows,count]); res.json({data,meta:meta(q,total)});
}
function audited(req:Request,res:Response,entity:string,action:string,fn:(tx:Prisma.TransactionClient)=>Promise<{id:string}>,created=false){
  return serial(async tx=>{const data=await fn(tx);await audit(tx,actor(req),action,entity,data.id);return data;}).then(data=>{res.status(created?201:200).json({data});});
}
admin.get('/products',async(req,res)=>{
  const q=page.extend({categoryId:id.optional(),active:activeFilter,lowStock:z.enum(['true','false']).optional()}).parse(req.query);
  const where:Prisma.ProductWhereInput={...sellerScope(req),active:q.active,categoryId:q.categoryId,stock:q.lowStock==='true'?{lte:5}:undefined,category:q.lowStock==='true'?{active:true}:undefined,OR:q.search?[{name:contains(q.search)},{sku:contains(q.search)}]:undefined};
  await list(res,q,db.product.findMany({where,include:{category:true,photo:photoSelect,seller:{select:{id:true,name:true}}},orderBy:[{name:'asc'},{id:'asc'}],...paging(q)}),db.product.count({where}));
});
async function validCategory(tx:Prisma.TransactionClient,categoryId:string){if(!await tx.category.findFirst({where:{id:categoryId,active:true}})) conflict('Choose an active category');}
admin.post('/products',(req,res)=>{
  const openingStockField=z.number().int().min(0).max(100000).default(0);
  const input=req.identity?.role==='SELLER'?{...sellerCatalogInput.extend({openingStock:openingStockField}).parse(req.body),cost:0}:catalogInput.extend({openingStock:openingStockField}).parse(req.body);
  const {sellerId,openingStock,...data}=input;enforceOwnerPermission(req,sellerId);
  return audited(req,res,'Product','CREATED',async tx=>{
    await validCategory(tx,data.categoryId);await checkSeller(tx,sellerId);
    return tx.product.create({data:{...data,costKnown:req.identity?.role!=='SELLER',sellerId,...sellerScope(req),stock:openingStock,
      ...(openingStock?{movements:{create:{actorId:actor(req),quantityDelta:openingStock,reason:'Opening stock'}}}:{})}});
  },true);
});
admin.patch('/products/:id',(req,res)=>{
  const {sellerId,...data}=(req.identity?.role==='SELLER'?sellerCatalogInput:catalogInput).partial().parse(req.body);enforceOwnerPermission(req,sellerId);
  return audited(req,res,'Product','UPDATED',async tx=>{
    const previous=await findManagedProduct(tx,req);
    if(data.categoryId && data.categoryId!==previous.categoryId) await validCategory(tx,data.categoryId);
    if(sellerId!==undefined&&sellerId!==previous.sellerId){
      await checkSeller(tx,sellerId);
      if(await tx.orderItem.findFirst({where:{productId:previous.id},select:{id:true}})) conflict('Ownership cannot change after a product has been ordered');
    }
    return tx.product.update({where:{id:previous.id},data:{...data,costKnown:'cost' in data&&data.cost!==undefined?true:undefined,sellerId}});
  });
});
admin.delete('/products/:id',(req,res)=>audited(req,res,'Product','ARCHIVED',async tx=>{
  const p=await findManagedProduct(tx,req);return tx.product.update({where:{id:p.id},data:{active:false}});
}));
admin.put('/products/:id/photo',rateLimit({windowMs:60_000,limit:15,standardHeaders:'draft-8',legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:{code:'RATE_LIMIT',message:'Too many uploads. Try again in a minute.'}})}),raw({type:photoTypes,limit:photoLimit,inflate:false}),async(req,res)=>{
  const productId=param(req);
  if(!await db.product.findFirst({where:{id:productId,...sellerScope(req)},select:{id:true}})) missing();
  const bytes=new Uint8Array(await normalizePhoto(req.body));
  await audited(req,res,'ProductPhoto','PHOTO_UPLOADED',async tx=>{
    const p=await findManagedProduct(tx,req);
    const photo=await tx.productPhoto.upsert({where:{productId:p.id},create:{productId:p.id,bytes},update:{bytes},select:{updatedAt:true}});
    return {id:p.id,photo};
  });
});
admin.delete('/products/:id/photo',(req,res)=>audited(req,res,'ProductPhoto','PHOTO_REMOVED',async tx=>{
  const p=await findManagedProduct(tx,req);await tx.productPhoto.deleteMany({where:{productId:p.id}});return {id:p.id};
}));
admin.get('/categories',async(req,res)=>{
  const q=page.extend({active:activeFilter}).parse(req.query);
  const where={active:q.active,name:q.search?contains(q.search):undefined};
  await list(res,q,db.category.findMany({where,orderBy:{name:'asc'},...paging(q)}),db.category.count({where}));
});
admin.post('/categories',(req,res)=>audited(req,res,'Category','CREATED',tx=>tx.category.create({data:categoryBody.parse(req.body)}),true));
admin.patch('/categories/:id',(req,res)=>audited(req,res,'Category','UPDATED',tx=>tx.category.update({where:{id:param(req)},data:categoryBody.partial().parse(req.body)})));
admin.delete('/categories/:id',(req,res)=>audited(req,res,'Category','ARCHIVED',tx=>tx.category.update({where:{id:param(req)},data:{active:false}})));
admin.get('/orders',async(req,res)=>{
  const q=page.extend({status:status.optional(),method:method.optional(),paymentStatus:z.enum(['UNPAID','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED']).optional(),legacyTracking:z.literal('true').optional()}).parse(req.query);
  const where:Prisma.OrderWhereInput={status:q.status,shipments:q.legacyTracking?{none:{}}:undefined,payments:q.method||q.paymentStatus?{some:{method:q.method,status:q.paymentStatus}}:undefined,OR:q.search?[{customer:{email:contains(q.search)}},...(id.safeParse(q.search).success?[{id:q.search}]:[])]:undefined};
  const [orders,total]=await db.$transaction([db.order.findMany({where,include:{...orderInclude,customer:{select:person}},orderBy:[{createdAt:'desc'},{id:'desc'}],...paging(q)}),db.order.count({where})]);
  res.json({data:orders.map(order=>({...order,canEnableSellerFulfillment:canEnableSellerFulfillment(order)})),meta:meta(q,total)});
});
admin.patch('/orders/:id/status',async(req,res)=>res.json({data:await transition(param(req),actor(req),z.object({status}).strict().parse(req.body).status)}));
admin.post('/orders/:id/seller-fulfillment',async(req,res)=>res.json({data:await enableSellerFulfillment(param(req),actor(req))}));
admin.patch('/orders/:id/shipments/:shipmentId',async(req,res)=>res.json({data:await updateSellerShipment(param(req),id.parse(req.params.shipmentId),actor(req),'staff',staffShipmentAction.parse(req.body))}));
admin.patch('/orders/:id/tracking',async(req,res)=>{
  const orderId=param(req),body=z.object({carrier:text.max(80),trackingNumber:text.max(120)}).strict().parse(req.body);
  const data=await serial(async tx=>{
    const order=await tx.order.findUnique({where:{id:orderId},include:{_count:{select:{shipments:true}}}});if(!order) missing();
    if(order._count.shipments)conflict('Use individual package tracking for this order');
    if(order.courierShipmentId||order.courierLabelPending||order.deliveryIssue) conflict('Resolve the current shipment before editing tracking');
    if(!['PROCESSING','SHIPPED','DELIVERED'].includes(order.status)) conflict('Tracking can be recorded once the order is processing');
    if(order.carrier===body.carrier&&order.trackingNumber===body.trackingNumber) return order;
    const updated=await tx.order.update({where:{id:orderId},data:body});
    await audit(tx,actor(req),'TRACKING_UPDATED','Order',orderId,body);
    await tx.notification.create({data:{userId:order.customerId,orderId,title:'Shipment tracking updated'}});
    return updated;
  });
  res.json({data});
});
admin.post('/orders/:id/confirm-payment',async(req,res)=>res.json({data:await capture(param(req),actor(req),'COD')}));
admin.post('/orders/:id/courier-label',async(req,res)=>res.json({data:await labelShipment(param(req),actor(req))}));
admin.post('/orders/:id/courier-sync',async(req,res)=>res.json({data:await syncShipment(param(req),actor(req))}));
admin.post('/orders/:id/shipment-action',async(req,res)=>res.json({data:await manageShipment(param(req),actor(req),shipmentAction.parse(req.body))}));
const postalCode=z.string().regex(/^\d{4}$/);
admin.get('/cod-coverage',async(req,res)=>{
  const q=page.parse(req.query),where=q.search?{OR:[{postalCode:contains(q.search)},{name:contains(q.search)}]}:{};
  const [settings,zones,total]=await Promise.all([businessSettings(),db.codDeliveryZone.findMany({where,...paging(q),orderBy:{postalCode:'asc'}}),db.codDeliveryZone.count({where})]);
  res.json({data:{requireCodCoverage:settings.requireCodCoverage,fallbackFee:settings.shippingFee,zones},meta:meta(q,total)});
});
admin.put('/cod-coverage',async(req,res)=>{
  const data=z.object({requireCodCoverage:z.boolean()}).strict().parse(req.body);
  await serial(async tx=>{
    if(data.requireCodCoverage&&!await tx.codDeliveryZone.count({where:{enabled:true}}))conflict('Add an enabled postal code first');
    const settings=await businessSettings(tx);
    await tx.businessSetting.upsert({where:{id:1},create:{id:1,...settings,...data},update:data});
    await audit(tx,actor(req),'COD_COVERAGE_POLICY_UPDATED','BusinessSetting','00000000-0000-4000-8000-000000000001',data);
  });res.json({data});
});
admin.put('/cod-coverage/:postalCode',async(req,res)=>{
  const code=postalCode.parse(req.params.postalCode),input=z.object({name:text,shippingFee:z.number().int().min(0).max(10000000),enabled:z.boolean()}).strict().parse(req.body);
  const data=await serial(async tx=>{
    const row=await tx.codDeliveryZone.upsert({where:{postalCode:code},create:{postalCode:code,...input},update:input});
    await audit(tx,actor(req),'COD_ZONE_UPDATED','CodDeliveryZone',`00000000-0000-4000-8000-00000000${code}`,{postalCode:code,...input});return row;
  });res.json({data});
});
admin.get('/cod-remittances',async(req,res)=>{
  const q=page.extend({state:z.enum(['open','matched','variance']).optional()}).parse(req.query);
  const {skip,take}=paging(q);
  const variance=Prisma.sql`r.received::bigint+r.fee-p.amount`;
  const condition=q.state==='open'?Prisma.sql`AND r."paymentId" IS NULL`:q.state==='matched'?Prisma.sql`AND ${variance}=0`:q.state==='variance'?Prisma.sql`AND ${variance}<>0`:Prisma.empty;
  const from=Prisma.sql`FROM "Payment" p LEFT JOIN "CodRemittance" r ON r."paymentId"=p.id WHERE p.method='COD' AND p."paidAt" IS NOT NULL ${condition}`;
  const [rows,[count]]=await db.$transaction([
    db.$queryRaw<Record<string,unknown>[]>(Prisma.sql`SELECT p.id,p."orderId",p."paidAt",p.amount, CASE WHEN r."paymentId" IS NULL THEN NULL ELSE to_jsonb(r) END AS remittance, (${variance})::double precision AS variance ${from} ORDER BY p."paidAt" DESC,p.id DESC LIMIT ${take} OFFSET ${skip}`),
    db.$queryRaw<{total:bigint}[]>(Prisma.sql`SELECT count(*) AS total ${from}`),
  ],{isolationLevel:'RepeatableRead'});
  res.json({data:rows,meta:meta(q,Number(count.total))});
});
const remittanceCents=z.number().int().min(0).max(2147483647);
const remittanceBody=z.object({reference:text,received:remittanceCents,fee:remittanceCents,note:text.optional()}).strict();
admin.post('/cod-remittances/import/preview',async(req,res)=>res.json({data:await previewStatement(statementBody.parse(req.body).csv,actor(req))}));
admin.post('/cod-remittances/import/commit',async(req,res)=>{
  const body=statementBody.extend({token:z.string().regex(/^[a-f0-9]{64}$/)}).parse(req.body);
  res.status(201).json({data:await importStatement(body.csv,actor(req),body.token)});
});
admin.post('/cod-remittances/:id',async(req,res)=>{
  const paymentId=param(req),body=remittanceBody.parse(req.body);
  const data=await serial(async tx=>{
    const p=await tx.payment.findUnique({where:{id:paymentId},include:{remittance:true}});if(!p)missing();
    if(p.method!=='COD'||!p.paidAt)conflict('Only collected COD can be reconciled');
    if(p.remittance){if(p.remittance.reference===body.reference&&p.remittance.received===body.received&&p.remittance.fee===body.fee&&p.remittance.note===(body.note??null))return p.remittance;conflict('This collection already has a remittance record');}
    const variance=body.received+body.fee-p.amount;
    if(body.fee>p.amount||variance!==0&&!body.note)conflict('Explain any remittance discrepancy; fees cannot exceed the collection');
    const row=await tx.codRemittance.create({data:{paymentId,...body,reconciledAt:new Date()}});
    await audit(tx,actor(req),'COD_REMITTANCE_RECORDED','Payment',paymentId,{...body,variance});return row;
  });res.status(201).json({data});
});
admin.get('/cod-remittances/:id/corrections',async(req,res)=>{
  const paymentId=param(req),q=page.parse(req.query);
  await list(res,q,db.codRemittanceCorrection.findMany({where:{paymentId},...paging(q),orderBy:{revision:'desc'}}),db.codRemittanceCorrection.count({where:{paymentId}}));
});
admin.patch('/cod-remittances/:id',async(req,res)=>{
  const paymentId=param(req),{revision,reason,...body}=remittanceBody.extend({revision:z.number().int().nonnegative().max(2147483646),reason:text}).parse(req.body);
  const data=await serial(async tx=>{
    const current=await tx.codRemittance.findUnique({where:{paymentId},include:{payment:{select:{amount:true}}}});if(!current)missing();
    if(current.revision!==revision)conflict('This remittance changed. Refresh it before making another correction');
    const after={...body,note:body.note??null};
    const before={reference:current.reference,received:current.received,fee:current.fee,note:current.note};
    if(body.fee>current.payment.amount||body.received+body.fee!==current.payment.amount&&!body.note)conflict('Explain any remittance discrepancy; fees cannot exceed the collection');
    if(before.reference===after.reference&&before.received===after.received&&before.fee===after.fee&&before.note===after.note)conflict('Enter a change to record a correction');
    const row=await tx.codRemittance.update({where:{paymentId},data:{...after,revision:{increment:1}}});
    await tx.codRemittanceCorrection.create({data:{paymentId,revision:row.revision,actorId:actor(req),reason,before,after}});
    await audit(tx,actor(req),'COD_REMITTANCE_CORRECTED','Payment',paymentId,{revision:row.revision,reason});
    return row;
  });res.json({data});
});
admin.post('/inventory/adjustments',async(req,res)=>{
  const body=z.object({productId:id,quantityDelta:z.number().int().min(-100000).max(100000).refine(Boolean),reason:text}).strict().parse(req.body);
  await audited(req,res,'InventoryMovement','STOCK_ADJUSTED',async tx=>{
    const where={id:body.productId,...sellerScope(req)};
    const updated=await tx.product.updateMany({where:{...where,stock:{gte:Math.max(0,-body.quantityDelta),lte:2_000_000_000-Math.max(0,body.quantityDelta)}},data:{stock:{increment:body.quantityDelta}}});
    if(!updated.count){if(!await tx.product.findFirst({where})) missing(); conflict('Adjustment would put stock outside supported bounds');}
    return tx.inventoryMovement.create({data:{...body,actorId:actor(req)}});
  },true);
});
admin.get('/inventory/movements',async(req,res)=>{
  const q=page.extend({productId:id.optional()}).parse(req.query);
  const where:Prisma.InventoryMovementWhereInput={productId:q.productId,product:sellerScope(req),OR:q.search?[{reason:contains(q.search)},{product:{sku:contains(q.search)}}]:undefined};
  await list(res,q,db.inventoryMovement.findMany({where,include:{product:{select:{name:true,sku:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],...paging(q)}),db.inventoryMovement.count({where}));
});
const role=z.enum(['CUSTOMER','SELLER','STAFF','ADMIN','SUPER_ADMIN']);
admin.get('/users',async(req,res)=>{
  const q=page.extend({role:role.optional(),signedIn:z.enum(['true','false']).optional()}).parse(req.query);
  const validSession:Prisma.SessionWhereInput={expiresAt:{gt:new Date()},OR:[{mfaVerified:true},{user:{mfa:{is:null}}}]};
  const signedIn:Prisma.UserWhereInput={active:true,sessions:{some:validSession}};
  const where:Prisma.UserWhereInput={role:q.role,OR:q.search?[{email:contains(q.search)},{name:contains(q.search)}]:undefined,
    AND:q.signedIn==='true'?signedIn:q.signedIn==='false'?{NOT:signedIn}:undefined};
  const [rows,total]=await db.$transaction([
    db.user.findMany({where,select:{...person,sessions:{where:validSession,take:1,select:{expiresAt:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],...paging(q)}),
    db.user.count({where}),
  ]);
  res.json({data:rows.map(({sessions,...user})=>({...user,signedIn:user.active&&sessions.length>0})),meta:meta(q,total)});
});
admin.patch('/users/:id',guard('SUPER_ADMIN'),async(req,res)=>{
  const input=z.object({name:text,active:z.boolean()}).strict().parse(req.body);
  const operatorId=actor(req),target=param(req);
  if(operatorId===target) conflict('Use your profile to update your own account');
  const data=await serial(async tx=>{
    const operator=await tx.user.findFirst({where:{id:operatorId,active:true,role:'SUPER_ADMIN'},select:{id:true}});
    if(!operator) throw new Problem(403,'FORBIDDEN','Super administrator access is required');
    const current=await tx.user.findUniqueOrThrow({where:{id:target},select:person});
    if(current.name===input.name&&current.active===input.active)return current;
    const updated=await tx.user.update({where:{id:target},data:{...input,...(!input.active?{resetTokenHash:null,resetExpiresAt:null}:{})},select:person});
    if(!input.active) await tx.session.deleteMany({where:{userId:target}});
    await audit(tx,operatorId,'USER_ACCOUNT_UPDATED','User',target,{nameChanged:current.name!==input.name,previousActive:current.active,active:input.active});
    return updated;
  });
  res.json({data});
});
admin.patch('/users/:id/role',async(req,res)=>{
  const data=z.object({role}).strict().parse(req.body),target=param(req);
  if(target===actor(req)) conflict('You cannot change your own role');
  await audited(req,res,'User','ROLE_CHANGED',async tx=>{
    // Check the acting role in the same transaction as the privilege change.
    const operator=await tx.user.findFirst({where:{id:actor(req),active:true},select:{role:true}});
    if(!isAdminRole(operator?.role)) conflict('Administrator access changed; sign in again');
    const existing=await tx.user.findUnique({where:{id:target},select:{role:true}});if(!existing) missing();
    if((isAdminRole(existing.role)||isAdminRole(data.role))&&operator?.role!=='SUPER_ADMIN') throw new Problem(403,'FORBIDDEN','Only super administrators can manage administrator roles');
    const user=await tx.user.update({where:{id:target},data,select:person});
    await tx.session.deleteMany({where:{userId:target}});return user;
  });
});
admin.post('/payments/:id/refunds',async(req,res)=>{
  const paymentId=param(req),body=refundBody.parse(req.body);
  if(!await db.payment.findFirst({where:{id:paymentId,method:'COD'},select:{id:true}}))missing();
  if(body.providerRefundId)conflict('Only cash refunds are available');
  const key=checkoutKey.parse(req.get('Idempotency-Key'));
  res.status(201).json({data:await refund(paymentId,actor(req),body,undefined,key)});
});
admin.get('/sales-invoices/issuer',async(_req,res)=>res.json({data:await db.invoiceIssuer.findUnique({where:{id:1}})}));
admin.put('/sales-invoices/issuer',async(req,res)=>{
  const input=issuerBody.parse(req.body);
  const data=await serial(async tx=>{
    const row=await tx.invoiceIssuer.upsert({where:{id:1},create:{id:1,...input},update:input});
    await audit(tx,actor(req),'INVOICE_ISSUER_UPDATED','InvoiceIssuer','00000000-0000-4000-8000-000000000001');
    return row;
  });res.json({data});
});
admin.get('/sales-invoices',async(req,res)=>{
  const q=page.parse(req.query),where={OR:q.search?[{number:contains(q.search)},...(id.safeParse(q.search).success?[{orderId:q.search}]:[])]:undefined};
  await list(res,q,db.salesInvoice.findMany({where,...paging(q),orderBy:[{issuedAt:'desc'},{id:'desc'}],select:{id:true,orderId:true,number:true,issuedAt:true,voidedAt:true}}),db.salesInvoice.count({where}));
});
admin.get('/sales-invoices/:id',async(req,res)=>{
  const data=await db.salesInvoice.findUnique({where:{id:param(req)}});if(!data)missing();res.json({data});
});
admin.post('/sales-invoices/order/:id',async(req,res)=>res.status(201).json({data:await issueInvoice(param(req),actor(req),invoiceBody.parse(req.body))}));
admin.patch('/sales-invoices/:id/void',async(req,res)=>{
  const {reason}=z.object({reason:text}).strict().parse(req.body);
  res.json({data:await voidInvoice(param(req),actor(req),reason)});
});
admin.get('/payments/pending-refunds',async(req,res)=>{
  const q=page.parse(req.query),where={pendingRefundAt:{not:null}};
  const [rows,total]=await db.$transaction([db.payment.findMany({where,...paging(q),orderBy:[{pendingRefundAt:'asc'},{id:'asc'}],select:{id:true,orderId:true,pendingRefundAt:true,pendingProviderRefundId:true,pendingRefundDraft:true}}),db.payment.count({where})]);
  res.json({data:rows.map(({pendingRefundDraft,...row})=>({...row,recoverable:pendingRefundDraft!==null})),meta:meta(q,total)});
});
admin.get('/payments/expired-reservations',async(req,res)=>{
  const q=page.parse(req.query),match:Prisma.OrderWhereInput={reservationExpiresAt:{lte:new Date()},status:{in:['PENDING','CONFIRMED','PROCESSING']}};
  await list(res,q,db.order.findMany({where:match,...paging(q),orderBy:[{reservationExpiresAt:'asc'},{id:'asc'}],select:{id:true,status:true,reservationExpiresAt:true}}),db.order.count({where:match}));
});
admin.get('/settlements/:id',async(req,res)=>{
  const q=page.parse(req.query),{skip,take}=paging(q),sellerId=param(req);
  if(!await db.user.findUnique({where:{id:sellerId},select:{id:true}})) missing();
  const result=await sellerSettlement(sellerId,skip,take);
  res.json({data:result.data,meta:meta(q,result.total)});
});
admin.post('/settlements/:id/payouts',async(req,res)=>{
  const {amount,reference}=z.object({amount:positiveMoney,reference:text}).strict().parse(req.body);
  res.status(201).json({data:await recordSellerPayout(param(req),actor(req),amount,reference)});
});
admin.patch('/settlements/:id/payouts/:payoutId/reconcile',async(req,res)=>{
  const sellerId=param(req),payoutId=id.parse(req.params.payoutId),{amount,statementReference}=z.object({amount:positiveMoney,statementReference:text}).strict().parse(req.body);
  const data=await serial(async tx=>{
    const payout=await tx.sellerPayout.findFirst({where:{id:payoutId,sellerId}});if(!payout)missing();
    if(amount!==payout.amount)conflict('The statement amount does not match the payout');
    if(payout.reconciledAt){if(payout.statementReference===statementReference)return payout;conflict('This payout is already reconciled');}
    const row=await tx.sellerPayout.update({where:{id:payoutId},data:{statementReference,reconciledAt:new Date()}});
    await audit(tx,actor(req),'SELLER_PAYOUT_RECONCILED','SellerPayout',payoutId,{statementReference});return row;
  });res.json({data});
});
admin.get('/order-costs',async(req,res)=>{
  const q=page.parse(req.query),where={unitCostKnown:false,order:{payments:{some:{paidAt:{not:null}}}}};
  await list(res,q,db.orderItem.findMany({where,...paging(q),orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,orderId:true,name:true,sku:true,quantity:true}}),db.orderItem.count({where}));
});
admin.patch('/order-costs/:id',async(req,res)=>{
  const itemId=param(req),{unitCost,reason}=z.object({unitCost:money,reason:text}).strict().parse(req.body);
  const data=await serial(async tx=>{
    const result=await tx.orderItem.updateMany({where:{id:itemId,unitCostKnown:false,order:{payments:{some:{paidAt:{not:null}}}}},data:{unitCost,unitCostKnown:true}});
    if(!result.count) conflict('Only an unverified cost on a paid order can be corrected here');
    await audit(tx,actor(req),'ORDER_COST_VERIFIED','OrderItem',itemId,{unitCost,reason});
    return {id:itemId,unitCost};
  });
  res.json({data});
});
admin.patch('/returns/:id',async(req,res)=>res.json({data:await decideReturn(actor(req),param(req),returnDecision.parse(req.body))}));
admin.get('/returns',async(req,res)=>{
  const q=page.extend({status:z.enum(['REQUESTED','APPROVED','REJECTED','COMPLETED']).optional()}).parse(req.query);
  const where={status:q.status,OR:q.search?[{reason:contains(q.search)},...(id.safeParse(q.search).success?[{orderItem:{orderId:q.search}}]:[])]:undefined};
  await list(res,q,db.returnRequest.findMany({where,...paging(q),orderBy:[{createdAt:'desc'},{id:'desc'}],include:{orderItem:{include:{order:{include:{payments:true}}}}}}),db.returnRequest.count({where}));
});
admin.get('/expenses',async(req,res)=>{
  const q=page.parse(req.query);
  const where:Prisma.ExpenseWhereInput={voidedAt:null,OR:q.search?[{category:contains(q.search)},{description:contains(q.search)}]:undefined};
  await list(res,q,db.expense.findMany({where,orderBy:[{incurredAt:'desc'},{id:'desc'}],...paging(q)}),db.expense.count({where}));
});
admin.post('/expenses',(req,res)=>audited(req,res,'Expense','CREATED',tx=>tx.expense.create({data:{...expenseBody.parse(req.body),actorId:actor(req)}}),true));
admin.patch('/expenses/:id',(req,res)=>audited(req,res,'Expense','UPDATED',tx=>tx.expense.update({where:{id:param(req),voidedAt:null},data:expenseBody.partial().parse(req.body)})));
admin.delete('/expenses/:id',(req,res)=>audited(req,res,'Expense','VOIDED',tx=>tx.expense.update({where:{id:param(req),voidedAt:null},data:{voidedAt:new Date()}})));
admin.get('/coupons',async(req,res)=>{
  const q=page.extend({active:activeFilter}).parse(req.query);
  const where={sellerId:null,active:q.active,code:q.search?contains(q.search):undefined};
  await list(res,q,db.coupon.findMany({where,orderBy:{code:'asc'},...paging(q)}),db.coupon.count({where}));
});
admin.post('/coupons',(req,res)=>{
  const data=couponBody.parse(req.body);couponValid(data);
  return audited(req,res,'Coupon','CREATED',tx=>tx.coupon.create({data}),true);
});
admin.patch('/coupons/:id',(req,res)=>{
  const data=couponBody.partial().parse(req.body);
  return audited(req,res,'Coupon','UPDATED',async tx=>{
    const current=await tx.coupon.findUniqueOrThrow({where:{id:param(req),sellerId:null}});couponValid({...current,...data});
    return tx.coupon.update({where:{id:current.id},data});
  });
});
admin.delete('/coupons/:id',(req,res)=>audited(req,res,'Coupon','ARCHIVED',tx=>tx.coupon.update({where:{id:param(req),sellerId:null},data:{active:false}})));
admin.get('/audit-logs',async(req,res)=>{
  const q=page.parse(req.query);
  const where:Prisma.AuditLogWhereInput={OR:q.search?[{action:contains(q.search)},{entityType:contains(q.search)}]:undefined};
  await list(res,q,db.auditLog.findMany({where,orderBy:[{timestamp:'desc'},{id:'desc'}],...paging(q)}),db.auditLog.count({where}));
});

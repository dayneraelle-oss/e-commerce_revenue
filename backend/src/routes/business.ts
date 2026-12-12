import {Router} from 'express';
import {z} from 'zod';
import {actor,guard} from '../middleware/auth';
import {audit,db,id,meta,method,missing,page,paging,param,serial,text} from '../core';
import {address,businessSettings,checkout,checkoutKey,quoteCheckout,saleLines} from '../services/commerce';

export const business=Router();
const sale=z.object({customerId:id,address,lines:saleLines}).strict();
const saleInput=(data:z.infer<typeof sale>)=>({address:data.address,method:'COD' as const});
business.get('/sales',async(req,res)=>{
  const q=page.parse(req.query);
  const where={checkoutKey:{startsWith:'manual:'},OR:q.search?[{customer:{email:{contains:q.search,mode:'insensitive' as const}}},...(id.safeParse(q.search).success?[{id:q.search}]:[])]:undefined};
  const [data,total]=await db.$transaction([db.order.findMany({where,...paging(q),orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,status:true,total:true,createdAt:true,customer:{select:{email:true}}}}),db.order.count({where})]);
  res.json({data,meta:meta(q,total)});
});
business.post('/sales/quote',async(req,res)=>{
  const data=sale.parse(req.body);
  res.json({data:await quoteCheckout(data.customerId,saleInput(data),data.lines)});
});
business.post('/sales',async(req,res)=>{
  const data=sale.extend({quoteToken:z.string().regex(/^[a-f0-9]{64}$/)}).parse(req.body);
  const result=await checkout(data.customerId,checkoutKey.parse(req.get('idempotency-key')),saleInput(data),data.quoteToken,{operatorId:actor(req),lines:data.lines});
  res.status(result.created?201:200).json({data:{id:result.order.id,total:result.order.total,status:result.order.status}});
});

const customerFilter=page.extend({active:z.enum(['true','false']).transform(v=>v==='true').optional()});
business.get('/customers',async(req,res)=>{
  const q=customerFilter.parse(req.query);
  const search=q.search?{contains:q.search,mode:'insensitive' as const}:undefined;
  const where={role:'CUSTOMER' as const,active:q.active,OR:search?[{name:search},{email:search}]:undefined};
  const [data,total]=await db.$transaction([
    db.user.findMany({where,...paging(q),orderBy:[{name:'asc'},{id:'asc'}],select:{id:true,name:true,email:true,active:true,createdAt:true,_count:{select:{orders:true}}}}),
    db.user.count({where})
  ]);
  res.json({data,meta:meta(q,total)});
});
business.get('/customers/:id',guard('ADMIN'),async(req,res)=>{
  const q=page.parse(req.query),customerId=param(req);
  const customer=await db.user.findFirst({where:{id:customerId,role:'CUSTOMER'},select:{id:true,email:true,name:true,active:true,createdAt:true}});
  if(!customer) missing();
  const paid={order:{customerId},paidAt:{not:null}};
  const [orders,total,paidOrders,captures,refunds]=await db.$transaction([
    db.order.findMany({where:{customerId},...paging(q),orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,total:true,status:true,createdAt:true}}),db.order.count({where:{customerId}}),
    db.order.count({where:{customerId,payments:{some:{paidAt:{not:null}}}}}),db.payment.aggregate({where:paid,_sum:{amount:true}}),db.refund.aggregate({where:{payment:paid},_sum:{amount:true}})
  ]);
  res.json({data:{customer,orders,paidOrders,netSpending:(captures._sum.amount??0)-(refunds._sum.amount??0)},meta:meta(q,total)});
});
business.patch('/customers/:id/status',guard('ADMIN'),async(req,res)=>{
  const {active}=z.object({active:z.boolean()}).strict().parse(req.body),customerId=param(req);
  await serial(async tx=>{
    const updated=await tx.user.updateMany({where:{id:customerId,role:'CUSTOMER'},data:{active}});
    if(!updated.count) missing();
    if(!active) await tx.session.deleteMany({where:{userId:customerId}});
    await audit(tx,actor(req),active?'CUSTOMER_ACTIVATED':'CUSTOMER_DISABLED','User',customerId);
  });
  res.json({data:null});
});
business.get('/transactions',guard('ADMIN'),async(req,res)=>{
  const q=page.extend({method:method.optional(),status:z.enum(['UNPAID','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED']).optional(),captured:z.literal('true').optional()}).parse(req.query);
  const contains=q.search?{contains:q.search,mode:'insensitive' as const}:undefined;
  const where={method:q.method,status:q.status,...(q.captured?{paidAt:{not:null}}:{}),OR:q.search?[{reference:contains},{order:{customer:{email:contains}}},...(id.safeParse(q.search).success?[{id:q.search},{orderId:q.search}]:[])]:undefined};
  const [rows,total]=await db.$transaction([
    db.payment.findMany({where,...paging(q),orderBy:[...(q.captured?[{paidAt:'desc' as const}]:[]),{createdAt:'desc'},{id:'desc'}],select:{id:true,orderId:true,amount:true,method:true,status:true,reference:true,paidAt:true,createdAt:true,order:{select:{customer:{select:{name:true,email:true}}}},refunds:{select:{amount:true}}}}),db.payment.count({where})
  ]);
  res.json({data:rows.map(({order,refunds,...row})=>({...row,customer:order.customer,refunded:refunds.reduce((sum,r)=>sum+r.amount,0)})),meta:meta(q,total)});
});
business.get('/refunds',guard('ADMIN'),async(req,res)=>{
  const q=page.parse(req.query);
  const where={OR:q.search?[{reason:{contains:q.search,mode:'insensitive' as const}},{payment:{order:{customer:{email:{contains:q.search,mode:'insensitive' as const}}}}},...(id.safeParse(q.search).success?[{id:q.search},{payment:{orderId:q.search}}]:[])]:undefined};
  const [data,total]=await db.$transaction([db.refund.findMany({where,...paging(q),orderBy:[{refundedAt:'desc'},{id:'desc'}],select:{id:true,paymentId:true,amount:true,reason:true,refundedAt:true,payment:{select:{orderId:true,method:true}}}}),db.refund.count({where})]);
  res.json({data,meta:meta(q,total)});
});
business.get('/settings',guard('ADMIN'),async(_req,res)=>res.json({data:await businessSettings()}));
business.put('/settings',guard('ADMIN'),async(req,res)=>{
  const data=z.object({name:text,shippingFee:z.number().int().min(0).max(10000000),taxBps:z.number().int().min(0).max(10000)}).strict().parse(req.body);
  const saved=await serial(async tx=>{
    const settings=await tx.businessSetting.upsert({where:{id:1},create:{id:1,...data},update:data,select:{name:true,shippingFee:true,taxBps:true}});
    await audit(tx,actor(req),'BUSINESS_SETTINGS_UPDATED','BusinessSetting','00000000-0000-4000-8000-000000000001',data);
    return settings;
  });
  res.json({data:saved});
});

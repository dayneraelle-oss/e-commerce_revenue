import {Router} from 'express';
import {db,meta,missing,page,paging,param} from '../core';
import {actor,guard} from '../middleware/auth';
import {operationsPrefix,roleInbox} from '../services/order-notifications';
import {z} from 'zod';

export const notifications=Router();
notifications.use(guard());
notifications.get('/',async(req,res)=>{
  const where={userId:actor(req),...roleInbox(req.identity!.role)};
  const q=page.extend({filter:z.enum(['all','unread']).default('all')}).parse(req.query),filter={...where,...(q.filter==='unread'?{readAt:null}:{})};
  const [items,unread,total]=await db.$transaction([
    db.notification.findMany({where:filter,select:{id:true,orderId:true,verificationId:true,title:true,readAt:true,createdAt:true},orderBy:[{createdAt:'desc'},{id:'desc'}],...paging(q)}),
    db.notification.count({where:{...where,readAt:null}}),
    db.notification.count({where:filter})
  ]);
  res.json({data:{items:items.map(i=>({...i,title:i.title.startsWith(operationsPrefix)?i.title.slice(operationsPrefix.length):i.title})),unread},meta:meta(q,total)});
});
notifications.patch('/read',async(req,res)=>{
  await db.notification.updateMany({where:{userId:actor(req),...roleInbox(req.identity!.role),readAt:null},data:{readAt:new Date()}});
  res.json({data:null});
});
notifications.patch('/:id/read',async(req,res)=>{
  const where={id:param(req),userId:actor(req),...roleInbox(req.identity!.role)};
  const {count}=await db.notification.updateMany({where:{...where,readAt:null},data:{readAt:new Date()}});
  if(!count&&!await db.notification.findFirst({where,select:{id:true}})) missing();
  res.json({data:null});
});

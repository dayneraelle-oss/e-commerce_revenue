import {Router} from 'express';
import {db,missing,param} from '../core';
import {actor,guard} from '../middleware/auth';

export const notifications=Router();
notifications.use(guard('CUSTOMER','SELLER'));
notifications.get('/',async(req,res)=>{
  const where={userId:actor(req),forSeller:req.identity?.role==='SELLER'};
  const [items,unread]=await db.$transaction([
    db.notification.findMany({where,select:{id:true,orderId:true,title:true,readAt:true,createdAt:true},orderBy:[{createdAt:'desc'},{id:'desc'}],take:30}),
    db.notification.count({where:{...where,readAt:null}})
  ]);
  res.json({data:{items,unread}});
});
notifications.patch('/read',async(req,res)=>{
  await db.notification.updateMany({where:{userId:actor(req),forSeller:req.identity?.role==='SELLER',readAt:null},data:{readAt:new Date()}});
  res.json({data:null});
});
notifications.patch('/:id/read',async(req,res)=>{
  const where={id:param(req),userId:actor(req),forSeller:req.identity?.role==='SELLER'};
  const {count}=await db.notification.updateMany({where:{...where,readAt:null},data:{readAt:new Date()}});
  if(!count&&!await db.notification.findFirst({where,select:{id:true}})) missing();
  res.json({data:null});
});

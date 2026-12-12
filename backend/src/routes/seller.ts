import {Router} from 'express';
import {db,meta,page,paging} from '../core';
import {actor,guard} from '../middleware/auth';
import {sellerSettlement} from '../services/settlements';

export const seller=Router();
seller.use(guard('SELLER'));
seller.get('/summary',async(req,res)=>{
  const sellerId=actor(req);
  const [active,lowStock,units]=await db.$transaction([
    db.product.count({where:{sellerId,active:true}}),
    db.product.count({where:{sellerId,active:true,stock:{lte:5}}}),
    db.orderItem.aggregate({where:{sellerSnapshotId:sellerId,order:{payments:{some:{paidAt:{not:null}}}}},_sum:{quantity:true}}),
  ]);
  res.json({data:{active,lowStock,paidUnits:units._sum.quantity??0}});
});
seller.get('/sales',async(req,res)=>{
  const q=page.parse(req.query),sellerId=actor(req);
  const where={sellerSnapshotId:sellerId,order:{payments:{some:{paidAt:{not:null}}}},name:q.search?{contains:q.search,mode:'insensitive' as const}:undefined};
  const [rows,total]=await db.$transaction([
    db.orderItem.findMany({where,...paging(q),orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,name:true,sku:true,quantity:true,unitPrice:true,discount:true,createdAt:true,returns:{select:{amount:true,resalableQuantity:true}}}}),
    db.orderItem.count({where}),
  ]);
  res.json({data:rows.map(({returns,unitPrice,discount,...row})=>({...row,netMerchandise:row.quantity*unitPrice-discount-returns.reduce((sum,x)=>sum+x.amount,0),returnedUnits:returns.reduce((sum,x)=>sum+x.resalableQuantity,0)})),meta:meta(q,total)});
});
seller.get('/settlement',async(req,res)=>{
  const q=page.parse(req.query),{skip,take}=paging(q);
  const result=await sellerSettlement(actor(req),skip,take);
  res.json({data:result.data,meta:meta(q,result.total)});
});

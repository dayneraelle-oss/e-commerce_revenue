import {Router} from 'express';
import {db,id,meta,page,paging} from '../core';
import {z} from 'zod';
import {actor,guard} from '../middleware/auth';
import {sellerSettlement} from '../services/settlements';
import {filters,previousPeriod,windowFor} from '../services/reports';

export const seller=Router();
seller.use(guard('SELLER'));
seller.get('/dashboard',async(req,res)=>{
  const sellerId=actor(req),dates=filters.parse(req.query),currentRange=windowFor(dates),priorRange=windowFor(previousPeriod(dates));
  const totals=async(range:ReturnType<typeof windowFor>)=>{
    const [row]=await db.$queryRaw<{orders:bigint;customers:bigint;revenue:bigint}[]>`
      SELECT COUNT(DISTINCT o.id)::bigint AS orders, COUNT(DISTINCT o."customerId")::bigint AS customers,
      COALESCE(SUM(CASE WHEN EXISTS(SELECT 1 FROM "Payment" p WHERE p."orderId"=o.id AND p.method='COD' AND p."paidAt" IS NOT NULL)
       THEN i.quantity::bigint*i."unitPrice"-i.discount-COALESCE((SELECT SUM(r.amount) FROM "RefundLine" r WHERE r."orderItemId"=i.id),0) ELSE 0 END),0)::bigint AS revenue
      FROM "OrderItem" i JOIN "Order" o ON o.id=i."orderId" WHERE i."sellerSnapshotId"=${sellerId}::uuid AND o.status<>'CANCELLED' AND o."createdAt">=${range.gte} AND o."createdAt"<${range.lt}`;
    return {orders:Number(row.orders),customers:Number(row.customers),revenue:Number(row.revenue)};
  };
  const [current,previous,products,previousProducts]=await Promise.all([totals(currentRange),totals(priorRange),db.product.count({where:{sellerId}}),db.product.count({where:{sellerId,createdAt:{lt:currentRange.gte}}})]);
  res.json({data:{current:{...current,products},previous:{...previous,products:previousProducts}}});
});
seller.get('/summary',async(req,res)=>{
  const sellerId=actor(req);
  const [active,lowStock,units]=await db.$transaction([
    db.product.count({where:{sellerId,active:true}}),
    db.product.count({where:{sellerId,active:true,stock:{lte:5}}}),
    db.orderItem.aggregate({where:{sellerSnapshotId:sellerId,order:{payments:{some:{paidAt:{not:null}}}}},_sum:{quantity:true}}),
  ]);
  res.json({data:{active,lowStock,paidUnits:units._sum.quantity??0}});
});
seller.get('/orders',async(req,res)=>{
  const sellerId=actor(req),q=page.extend({order:id.optional()}).parse(req.query);
  const where={id:q.order,items:{some:{sellerSnapshotId:sellerId,name:q.search?{contains:q.search,mode:'insensitive' as const}:undefined}}};
  const [orders,total]=await db.$transaction([db.order.findMany({where,...paging(q),orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,status:true,deliveryIssue:true,createdAt:true,items:{where:{sellerSnapshotId:sellerId},select:{name:true,quantity:true,unitPrice:true,discount:true}}}}),db.order.count({where})]);
  res.json({data:orders.map(o=>({...o,merchandise:o.items.reduce((total,i)=>total+i.quantity*i.unitPrice-i.discount,0)})),meta:meta(q,total)});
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

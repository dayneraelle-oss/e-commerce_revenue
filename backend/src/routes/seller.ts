import {Router} from 'express';
import {audit,db,id,meta,page,paging,param,serial,shipmentSelect} from '../core';
import {couponBody,couponValid} from '../services/vouchers';
import {z} from 'zod';
import {actor,guard} from '../middleware/auth';
import {sellerSettlement} from '../services/settlements';
import {filters,previousPeriod,windowFor} from '../services/reports';
import {sellerShipmentAction,updateSellerShipment} from '../services/seller-shipments';

export const seller=Router();
seller.use(guard('SELLER'));
const shippingSettings=z.object({shippingFee:z.number().int().min(0).max(10000000).nullable()}).strict();
seller.get('/shipping-settings',async(req,res)=>{
  const seller=await db.user.findUniqueOrThrow({where:{id:actor(req)},select:{sellerShippingFee:true}});
  res.json({data:{shippingFee:seller.sellerShippingFee}});
});
seller.put('/shipping-settings',async(req,res)=>{
  const {shippingFee}=shippingSettings.parse(req.body),sellerId=actor(req);
  await serial(async tx=>{
    await tx.user.update({where:{id:sellerId,active:true,role:'SELLER'},data:{sellerShippingFee:shippingFee}});
    await audit(tx,sellerId,'SELLER_SHIPPING_UPDATED','User',sellerId,{shippingFee});
  });
  res.json({data:{shippingFee}});
});
seller.get('/vouchers',async(req,res)=>{
  const q=page.parse(req.query),where={sellerId:actor(req),code:q.search?{contains:q.search,mode:'insensitive' as const}:undefined};
  const [data,total]=await db.$transaction([db.coupon.findMany({where,orderBy:[{createdAt:'desc'},{id:'asc'}],...paging(q)}),db.coupon.count({where})]);
  res.json({data,meta:meta(q,total)});
});
seller.post('/vouchers',async(req,res)=>{
  const input=couponBody.parse(req.body),sellerId=actor(req);couponValid(input);
  const data=await serial(async tx=>{
    const voucher=await tx.coupon.create({data:{...input,sellerId}});
    await audit(tx,sellerId,'CREATED','Coupon',voucher.id);return voucher;
  });
  res.status(201).json({data});
});
seller.patch('/vouchers/:id',async(req,res)=>{
  const input=couponBody.partial().parse(req.body),sellerId=actor(req),where={id:param(req),sellerId};
  const data=await serial(async tx=>{
    const current=await tx.coupon.findUniqueOrThrow({where});couponValid({...current,...input});
    const voucher=await tx.coupon.update({where,data:input});
    await audit(tx,sellerId,'UPDATED','Coupon',voucher.id);return voucher;
  });
  res.json({data});
});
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
  const [orders,total]=await db.$transaction([db.order.findMany({where,...paging(q),orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,status:true,deliveryIssue:true,createdAt:true,address:true,shipments:{where:{sellerId},select:shipmentSelect},items:{where:{sellerSnapshotId:sellerId},select:{name:true,quantity:true,unitPrice:true,discount:true}}}}),db.order.count({where})]);
  res.json({data:orders.map(({address,shipments:[shipment],...o})=>({...o,shipment:shipment??null,shippingAddress:o.status==='PROCESSING'&&shipment&&['PENDING','READY'].includes(shipment.status)?address:null,merchandise:o.items.reduce((total,i)=>total+i.quantity*i.unitPrice-i.discount,0)})),meta:meta(q,total)});
});
seller.patch('/orders/:id/shipments/:shipmentId',async(req,res)=>res.json({data:await updateSellerShipment(param(req),id.parse(req.params.shipmentId),actor(req),'seller',sellerShipmentAction.parse(req.body))}));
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

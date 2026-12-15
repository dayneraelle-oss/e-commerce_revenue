import {Router} from 'express';
import {z} from 'zod';
import {type Prisma} from '@prisma/client';
import {conflict,customerOrder,customerPayment,db,id,meta,missing,orderInclude,page,paging,param,publicProduct,quantity,serial,status} from '../core';
import {actor,guard,isAdminRole} from '../middleware/auth';
import {address,businessSettings,checkout,checkoutBody,checkoutKey,orderPlacementBody,orderShipping,quoteCheckout,transition} from '../services/commerce';
import {requestReturn,returnInput} from '../services/returns';

export const shop=Router();
shop.get('/products/:id/photo',async(req,res)=>{
  const productId=param(req),user=req.identity;
  const photo=await db.productPhoto.findFirst({where:{productId,product:{OR:[{active:true,category:{active:true}},...(isAdminRole(user?.role)||user?.role==='STAFF'?[{id:productId}]:user?.role==='SELLER'?[{sellerId:user.id}]:[])]}},select:{bytes:true}});
  if(!photo) missing();
  res.set('Cross-Origin-Resource-Policy','cross-origin').type('image/webp').send(Buffer.from(photo.bytes));
});
shop.get('/categories',async(_req,res)=>res.json({data:await db.category.findMany({where:{active:true},orderBy:{name:'asc'}})}));
shop.get('/vouchers',async(req,res)=>{
  const q=page.extend({sellerId:id.optional()}).parse(req.query);
  const where:Prisma.CouponWhereInput={active:true,expiry:{gt:new Date()},sellerId:q.sellerId,
    seller:{role:'SELLER',active:true,products:{some:{active:true,stock:{gt:0},category:{active:true}}}},
    OR:[{usageLimit:null},{usageLimit:{gt:db.coupon.fields.used}}]};
  const [data,total]=await db.$transaction([db.coupon.findMany({where,orderBy:[{createdAt:'desc'},{id:'asc'}],...paging(q),select:{id:true,code:true,type:true,value:true,expiry:true,seller:{select:{id:true,name:true}}}}),db.coupon.count({where})]);
  res.json({data,meta:meta(q,total)});
});
shop.get('/products',async(req,res)=>{
  const q=page.extend({categoryId:id.optional(),sellerId:id.optional(),sort:z.enum(['newest','price_asc','price_desc']).default('newest')}).parse(req.query);
  const where:Prisma.ProductWhereInput={active:true,category:{active:true},categoryId:q.categoryId,sellerId:q.sellerId,OR:q.search?[{name:{contains:q.search,mode:'insensitive'}},{sku:{contains:q.search,mode:'insensitive'}}]:undefined};
  const orderBy:Prisma.ProductOrderByWithRelationInput=q.sort==='newest'?{createdAt:'desc'}:{price:q.sort==='price_asc'?'asc':'desc'};
  const [data,total]=await db.$transaction([db.product.findMany({where,orderBy:[orderBy,{id:'asc'}],select:publicProduct,...paging(q)}),db.product.count({where})]);
  res.json({data,meta:meta(q,total)});
});
shop.get('/highlights',async(_req,res)=>{
  const ranking=await db.$queryRaw<{id:string;units:bigint}[]>`SELECT i."productId" AS id, SUM(i.quantity)::bigint AS units FROM "OrderItem" i JOIN "Product" p ON p.id=i."productId" JOIN "Category" c ON c.id=p."categoryId" WHERE p.active AND c.active AND EXISTS (SELECT 1 FROM "Payment" pa WHERE pa."orderId"=i."orderId" AND pa.method='COD' AND pa."paidAt" IS NOT NULL) GROUP BY i."productId" ORDER BY units DESC,id LIMIT 7`;
  const products=await db.product.findMany({where:{id:{in:ranking.map(r=>r.id)},active:true,category:{active:true}},select:publicProduct});
  res.json({data:ranking.flatMap(r=>{const p=products.find(p=>p.id===r.id);return p?[{...p,units:Number(r.units)}]:[];})});
});
shop.get('/products/:id',async(req,res)=>{
  const data=await db.product.findFirst({where:{id:param(req),active:true,category:{active:true}},select:publicProduct});
  if(!data) missing(); res.json({data});
});
shop.use(['/cart','/checkout','/orders','/addresses','/saved-products'],guard('CUSTOMER'));
shop.get('/saved-products',async(req,res)=>{
  const data=await db.savedProduct.findMany({where:{userId:actor(req),product:{active:true,category:{active:true}}},orderBy:[{createdAt:'desc'},{productId:'asc'}],select:{product:{select:publicProduct}}});
  res.json({data:data.map(row=>row.product)});
});
shop.put('/saved-products/:id',async(req,res)=>{
  const userId=actor(req),productId=param(req);
  await serial(async tx=>{
    if(!await tx.product.findFirst({where:{id:productId,active:true,category:{active:true}},select:{id:true}})) missing();
    if(await tx.savedProduct.findUnique({where:{userId_productId:{userId,productId}}}))return;
    if(await tx.savedProduct.count({where:{userId}})>=100)conflict('You can save up to 100 products.');
    await tx.savedProduct.createMany({data:{userId,productId},skipDuplicates:true});
  });
  res.json({data:null});
});
shop.delete('/saved-products/:id',async(req,res)=>{
  await db.savedProduct.deleteMany({where:{userId:actor(req),productId:param(req)}});
  res.json({data:null});
});
shop.get('/addresses',async(req,res)=>res.json({data:await db.address.findMany({where:{userId:actor(req)},orderBy:{createdAt:'asc'}})}));
shop.post('/addresses',async(req,res)=>{
  const details=address.parse(req.body),userId=actor(req);
  const data=await serial(async tx=>{if(await tx.address.count({where:{userId}})>=20) conflict('You can save up to 20 addresses');return tx.address.create({data:{userId,details}});});
  res.status(201).json({data});
});
shop.patch('/addresses/:id',async(req,res)=>{
  const where={id:param(req),userId:actor(req)},details=address.parse(req.body);
  const data=await db.address.update({where,data:{details}});res.json({data});
});
shop.delete('/addresses/:id',async(req,res)=>{
  if(!(await db.address.deleteMany({where:{id:param(req),userId:actor(req)}})).count) missing();res.json({data:null});
});
shop.get('/cart',async(req,res)=>{
  const cart=await db.cart.findUnique({where:{userId:actor(req)},include:{items:{orderBy:{createdAt:'asc'},include:{product:{select:publicProduct}}}}});
  const items=cart?.items??[];
  const shipping=items.length?await orderShipping(db,items.map(i=>i.product.seller?.id??null),(await businessSettings()).shippingFee):0;
  res.json({data:{items,shipping,subtotal:items.reduce((a,i)=>a+i.quantity*i.product.price,0)}});
});
shop.post('/cart/items',async(req,res)=>{
  const body=z.object({productId:id,quantity}).strict().parse(req.body);
  const data=await serial(async tx=>{
    const product=await tx.product.findFirst({where:{id:body.productId,active:true,category:{active:true}}});
    if(!product) missing();
    const userId=actor(req);
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
    const cart=await tx.cart.upsert({where:{userId},create:{userId},update:{}});
    const where={cartId_productId:{cartId:cart.id,productId:product.id}};
    const prior=await tx.cartItem.findUnique({where});
    const count=(prior?.quantity??0)+body.quantity;
    if(count>99 || count>product.stock) conflict('Quantity exceeds available stock or the cart limit');
    if(!prior && await tx.cartItem.count({where:{cartId:cart.id}})>=40) conflict('Cart can contain at most 40 distinct products');
    return tx.cartItem.upsert({where,update:{quantity:count},create:{cartId:cart.id,productId:product.id,quantity:count}});
  });
  res.status(201).json({data});
});
shop.patch('/cart/items/:id',async(req,res)=>{
  const body=z.object({quantity}).strict().parse(req.body);
  const data=await serial(async tx=>{
    const item=await tx.cartItem.findFirst({where:{id:param(req),cart:{userId:actor(req)}},include:{product:{include:{category:true}}}});
    if(!item) missing();
    if(body.quantity>item.product.stock || !item.product.active || !item.product.category.active) conflict('This quantity is no longer available');
    return tx.cartItem.update({where:{id:item.id},data:body});
  }); res.json({data});
});
shop.delete('/cart/items/:id',async(req,res)=>{
  if(!(await db.cartItem.deleteMany({where:{id:param(req),cart:{userId:actor(req)}}})).count) missing();
  res.json({data:null});
});
shop.post('/checkout/quote',async(req,res)=>res.json({data:await quoteCheckout(actor(req),checkoutBody.parse(req.body))}));
shop.post('/checkout',async(req,res)=>{
  const {quoteToken,...input}=orderPlacementBody.parse(req.body);
  const result=await checkout(actor(req),checkoutKey.parse(req.get('idempotency-key')),input,quoteToken);
  res.status(result.created?201:200).json({data:customerOrder(result.order)});
});
shop.get('/orders/spending',async(req,res)=>{
  const customer=actor(req);
  const rows=await db.$queryRaw<{day:string;amount:bigint}[]>`
    WITH entries AS (
      SELECT p."paidAt" AS happened,p.amount::bigint AS amount FROM "Payment" p JOIN "Order" o ON o.id=p."orderId" WHERE o."customerId"=${customer}::uuid AND p.method='COD' AND p."paidAt" IS NOT NULL
      UNION ALL
      SELECT r."refundedAt",-r.amount::bigint FROM "Refund" r JOIN "Payment" p ON p.id=r."paymentId" JOIN "Order" o ON o.id=p."orderId" WHERE o."customerId"=${customer}::uuid AND p.method='COD' AND p."paidAt" IS NOT NULL
    ) SELECT (happened+interval '8 hours')::date::text AS day,SUM(amount)::bigint AS amount FROM entries
    WHERE happened>=date_trunc('month',timezone('UTC',now())+interval '8 hours')-interval '1 month 8 hours'
    GROUP BY day ORDER BY day`;
  const month=new Date(Date.now()+28800000).toISOString().slice(0,7);
  const current=rows.filter(r=>r.day.startsWith(month)),previous=rows.filter(r=>r.day<`${month}-01`);
  res.json({data:{total:current.reduce((sum,r)=>sum+Number(r.amount),0),previous:previous.reduce((sum,r)=>sum+Number(r.amount),0),series:current.map(r=>({period:r.day,value:Number(r.amount)}))}});
});
shop.get('/orders',async(req,res)=>{
  const q=page.extend({status:status.optional()}).parse(req.query);
  const where={customerId:actor(req),status:q.status};
  const [orders,total]=await db.$transaction([db.order.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],include:orderInclude,...paging(q)}),db.order.count({where})]);
  res.json({data:orders.map(customerOrder),meta:meta(q,total)});
});
shop.get('/orders/:id',async(req,res)=>{
  const data=await db.order.findFirst({where:{id:param(req),customerId:actor(req)},include:orderInclude});
  if(!data) missing(); res.json({data:customerOrder(data)});
});
shop.get('/orders/:id/invoice',async(req,res)=>{
  const order=await db.order.findFirst({where:{id:param(req),customerId:actor(req)},select:{salesInvoice:{select:{id:true,orderId:true,number:true,issuedAt:true,voidedAt:true,snapshot:true}}}});
  if(!order)missing();
  const invoice=order.salesInvoice;
  if(!invoice){res.json({data:null});return;}
  const {request,...snapshot}=invoice.snapshot as Record<string,unknown>;
  res.json({data:{...invoice,snapshot}});
});
shop.post('/orders/:id/cancel',async(req,res)=>res.json({data:customerOrder(await transition(param(req),actor(req),'CANCELLED',true))}));
shop.post('/orders/:id/returns',async(req,res)=>res.status(201).json({data:await requestReturn(actor(req),param(req),returnInput.parse(req.body))}));

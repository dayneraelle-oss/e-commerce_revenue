import {Router} from 'express';
import {z} from 'zod';
import {type Prisma} from '@prisma/client';
import {conflict,customerOrder,customerPayment,db,id,meta,missing,orderInclude,page,paging,param,publicProduct,quantity,serial,status} from '../core';
import {actor,guard,isAdminRole} from '../middleware/auth';
import {address,businessSettings,checkout,checkoutBody,checkoutKey,orderPlacementBody,quoteCheckout,transition} from '../services/commerce';
import {requestReturn,returnInput} from '../services/returns';

export const shop=Router();
shop.get('/products/:id/photo',async(req,res)=>{
  const productId=param(req),user=req.identity;
  const photo=await db.productPhoto.findFirst({where:{productId,product:{OR:[{active:true,category:{active:true}},...(isAdminRole(user?.role)||user?.role==='STAFF'?[{id:productId}]:user?.role==='SELLER'?[{sellerId:user.id}]:[])]}},select:{bytes:true}});
  if(!photo) missing();
  res.set('Cross-Origin-Resource-Policy','cross-origin').type('image/webp').send(Buffer.from(photo.bytes));
});
shop.get('/categories',async(_req,res)=>res.json({data:await db.category.findMany({where:{active:true},orderBy:{name:'asc'}})}));
shop.get('/products',async(req,res)=>{
  const q=page.extend({categoryId:id.optional(),sort:z.enum(['newest','price_asc','price_desc']).default('newest')}).parse(req.query);
  const where:Prisma.ProductWhereInput={active:true,category:{active:true},categoryId:q.categoryId,OR:q.search?[{name:{contains:q.search,mode:'insensitive'}},{sku:{contains:q.search,mode:'insensitive'}}]:undefined};
  const orderBy:Prisma.ProductOrderByWithRelationInput=q.sort==='newest'?{createdAt:'desc'}:{price:q.sort==='price_asc'?'asc':'desc'};
  const [data,total]=await db.$transaction([db.product.findMany({where,orderBy:[orderBy,{id:'asc'}],select:publicProduct,...paging(q)}),db.product.count({where})]);
  res.json({data,meta:meta(q,total)});
});
shop.get('/products/:id',async(req,res)=>{
  const data=await db.product.findFirst({where:{id:param(req),active:true,category:{active:true}},select:publicProduct});
  if(!data) missing(); res.json({data});
});
shop.use(['/cart','/checkout','/orders','/addresses'],guard('CUSTOMER'));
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
  res.json({data:{items,shipping:items.length?(await businessSettings()).shippingFee:0,subtotal:items.reduce((a,i)=>a+i.quantity*i.product.price,0)}});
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
shop.post('/orders/:id/cancel',async(req,res)=>res.json({data:customerOrder(await transition(param(req),actor(req),'CANCELLED',true))}));
shop.post('/orders/:id/returns',async(req,res)=>res.status(201).json({data:await requestReturn(actor(req),param(req),returnInput.parse(req.body))}));

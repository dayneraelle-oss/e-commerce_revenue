import {createHash,createHmac} from 'node:crypto';
import {Prisma, type OrderStatus} from '@prisma/client';
import {z} from 'zod';
import {audit, conflict, db, demoEnabled, id, method, missing, money, orderInclude, Problem, serial, text} from '../core';
import {sessionSecret} from '../middleware/auth';
import {cardEnabled} from './provider-config';
import {executeStripeRefund,verifyStripeRefund} from './stripe';
import {notifyOrder} from './order-notifications';

const settings=()=>({shipping:z.coerce.number().int().min(0).max(10000000).parse(process.env.SHIPPING_FEE_CENTAVOS??5000),taxBps:z.coerce.number().int().min(0).max(10000).parse(process.env.TAX_RATE_BPS??0)});
const commission=()=>z.coerce.number().int().min(0).max(10000).parse(process.env.SELLER_COMMISSION_BPS??0);
export const validatePricing=()=>{settings();commission();};
export const cardReservationMs=60*60_000;
export async function businessSettings(tx:Prisma.TransactionClient=db){
  const saved=await tx.businessSetting.findUnique({where:{id:1},select:{name:true,shippingFee:true,taxBps:true,requireCodCoverage:true}});
  const defaults=settings();
  return saved??{name:'Revenue Store',shippingFee:defaults.shipping,taxBps:defaults.taxBps,requireCodCoverage:false};
}
async function shippingBreakdown(tx:Prisma.TransactionClient,productSellerIds:readonly (string|null)[],fallbackFee:number){
  const owners=[...new Set(productSellerIds)].sort((a,b)=>(a??'').localeCompare(b??''));
  const sellerIds=owners.filter(id=>id!==null);
  const sellers=sellerIds.length?await tx.user.findMany({where:{id:{in:sellerIds}},select:{id:true,name:true,active:true,role:true,sellerShippingFee:true}}):[];
  const groups=owners.map(sellerId=>{
    const seller=sellers.find(s=>s.id===sellerId);
    return {ownerKey:sellerId??'platform',sellerId,sellerName:seller?.name??(sellerId?'Marketplace seller':'ShopEase'),fee:seller?.active&&seller.role==='SELLER'?seller.sellerShippingFee:null};
  });
  const shared=groups.map(group=>group.fee===null?1:0),shares=allocate(fallbackFee,shared);
  return groups.map(({fee,...group},i)=>({...group,shipping:fee??shares[i]}));
}
export async function orderShipping(tx:Prisma.TransactionClient,productSellerIds:readonly (string|null)[],fallbackFee:number){
  return (await shippingBreakdown(tx,productSellerIds,fallbackFee)).reduce((sum,group)=>sum+group.shipping,0);
}
export const address=z.object({recipient:text,street:text,city:text,province:text,postalCode:z.string().trim().regex(/^\d{4}$/),phone:z.string().trim().regex(/^[+\d][\d ()-]{6,19}$/)}).strict();
export const checkoutBody=z.object({address,method:z.literal('COD'),couponCode:z.string().trim().min(1).max(40).transform(v=>v.toUpperCase()).optional()}).strict();
export const orderPlacementBody=checkoutBody.extend({quoteToken:z.string().regex(/^[a-f0-9]{64}$/)});
export const checkoutKey=z.string().regex(/^[a-zA-Z0-9._-]{8,100}$/);
export const refundBody=z.object({reason:text,shipping:money.default(0),tax:money.default(0),lines:z.array(z.object({orderItemId:id,amount:money,resalableQuantity:z.number().int().min(0).max(99).default(0)}).strict()).max(40).default([]),physicalReturnAccepted:z.boolean().default(false),returnRequestId:id.optional(),providerRefundId:z.string().regex(/^re_[A-Za-z0-9]{8,100}$/).optional()}).strict();

// Largest remainder allocation, deterministic for ties (items are sorted by product ID).
export function allocate(discount:number, amounts:number[]){
  const sum=amounts.reduce((a,b)=>a+b,0);
  if(!sum || !discount) return amounts.map(()=>0);
  const shares=amounts.map((amount,index)=>{const product=BigInt(discount)*BigInt(amount);return {index,base:Number(product/BigInt(sum)),rest:product%BigInt(sum)};});
  const result=shares.map(x=>x.base);
  const remainder=discount-result.reduce((a,b)=>a+b,0);
  shares.sort((a,b)=>a.rest>b.rest?-1:a.rest<b.rest?1:a.index-b.index).slice(0,remainder).forEach(x=>result[x.index]++);
  return result;
}
type CheckoutInput=z.infer<typeof checkoutBody>;
export const saleLines=z.array(z.object({productId:id,quantity:z.number().int().min(1).max(99)}).strict()).min(1).max(40).refine(lines=>new Set(lines.map(l=>l.productId)).size===lines.length,'Choose each product only once');
type ManualLines=z.infer<typeof saleLines>;
async function manualCart(tx:Prisma.TransactionClient,customerId:string,lines:ManualLines){
  if(!await tx.user.findFirst({where:{id:customerId,role:'CUSTOMER',active:true},select:{id:true}})) missing();
  const products=await tx.product.findMany({where:{id:{in:lines.map(l=>l.productId)}},include:{category:true}});
  const items=[...lines].sort((a,b)=>a.productId.localeCompare(b.productId)).map(line=>{
    const product=products.find(p=>p.id===line.productId);if(!product) missing();return {...line,product};
  });
  return {id:null,items};
}
async function priceCart(tx:Prisma.TransactionClient,customerId:string,input:CheckoutInput,lines?:ManualLines){
  const cart=lines?await manualCart(tx,customerId,lines):await tx.cart.findUnique({where:{userId:customerId},include:{items:{orderBy:{productId:'asc'},include:{product:{include:{category:true}}}}}});
  if(!cart?.items.length) conflict('Cart is empty');
  for(const {product,quantity} of cart.items) if(!product.active||!product.category.active||product.stock<quantity) conflict(`${product.name} is no longer available in that quantity`);
  const amounts=cart.items.map(i=>i.quantity*i.product.price);
  const subtotal=amounts.reduce((a,b)=>a+b,0);
  if(subtotal>1_000_000_000) conflict('Order exceeds the checkout amount limit');
  let discount=0;let couponId:string|undefined;
  let eligibleAmounts=amounts;
  if(input.couponCode){
    const coupon=await tx.coupon.findUnique({where:{code:input.couponCode},include:{seller:{select:{active:true,role:true}}}});
    if(!coupon?.active || coupon.expiry<=new Date() || (coupon.usageLimit!==null && coupon.used>=coupon.usageLimit) || (coupon.sellerId&&(!coupon.seller?.active||coupon.seller.role!=='SELLER'))) conflict('Coupon is unavailable or has reached its usage limit');
    if(coupon.sellerId) eligibleAmounts=amounts.map((amount,index)=>cart.items[index].product.sellerId===coupon.sellerId?amount:0);
    const eligibleSubtotal=eligibleAmounts.reduce((a,b)=>a+b,0);
    if(coupon.sellerId&&!eligibleSubtotal) conflict('This voucher only applies to eligible items from its seller');
    discount=coupon.type==='FIXED'?Math.min(eligibleSubtotal,coupon.value):Math.floor(eligibleSubtotal*coupon.value/100);
    couponId=coupon.id;
  }
  const {shippingFee,taxBps,requireCodCoverage}=await businessSettings(tx),net=subtotal-discount;
  const zone=await tx.codDeliveryZone.findUnique({where:{postalCode:input.address.postalCode}});
  if(zone?.enabled===false||requireCodCoverage&&!zone)throw new Problem(409,'COD_AREA_UNAVAILABLE','Cash on delivery is not available for this postal code');
  const groups=await shippingBreakdown(tx,cart.items.map(i=>i.product.sellerId),zone?.shippingFee??shippingFee);
  const shipping=groups.reduce((sum,group)=>sum+group.shipping,0);
  const tax=Math.floor((net*taxBps+5000)/10000);
  const total=net+shipping+tax;
  if(total>2_147_483_647)conflict('Order exceeds the checkout amount limit');
  const quote={subtotal,discount,shipping,tax,total,currency:'PHP'};
  const shares=allocate(discount,eligibleAmounts);
  const groupNet=groups.map(group=>cart.items.reduce((sum,item,i)=>sum+(item.product.sellerId===group.sellerId?amounts[i]-shares[i]:0),0));
  const taxShares=allocate(tax,groupNet);
  const shipments=groups.some(group=>group.sellerId)?groups.map(({shipping,...group},i)=>({...group,collectAmount:groupNet[i]+shipping+taxShares[i]})):[];
  return {cart,quote,shares,couponId,shipments};
}
function quoteSignature(userId:string,input:CheckoutInput,priced:Awaited<ReturnType<typeof priceCart>>){
  return createHmac('sha256',sessionSecret()).update(JSON.stringify([userId,input,priced.quote,priced.couponId,priced.shares,priced.shipments.map(s=>[s.ownerKey,s.collectAmount]),priced.cart.items.map(i=>[i.productId,i.quantity,i.product.price,i.product.sellerId])])).digest('hex');
}
export async function quoteCheckout(userId:string,input:CheckoutInput,lines?:ManualLines){
  return serial(async tx=>{const priced=await priceCart(tx,userId,input,lines);return {...priced.quote,quoteToken:quoteSignature(userId,input,priced)};});
}
export async function checkout(customerId:string,key:string,input:CheckoutInput,quoteToken?:string,manual?:{operatorId:string;lines:ManualLines}){
  if(manual) key=`manual:${key}`;
  const fingerprint=createHash('sha256').update(JSON.stringify(manual?[input,[...manual.lines].sort((a,b)=>a.productId.localeCompare(b.productId))]:input)).digest('hex');
  const where={customerId_checkoutKey:{customerId,checkoutKey:key}};
  const replay=(order:NonNullable<Awaited<ReturnType<typeof lookup>>>)=>{
    if(order.checkoutFingerprint!==fingerprint) conflict('This checkout key was used for different details');
    return {order,created:false};
  };
  const lookup=()=>db.order.findUnique({where,include:orderInclude});
  try { return await serial(async tx=>{
    const previous=await tx.order.findUnique({where,include:orderInclude});
    if(previous) return replay(previous);
    const priced=await priceCart(tx,customerId,input,manual?.lines);
    const {cart,quote,shares,couponId,shipments}=priced;
    if(quoteToken && quoteSignature(customerId,input,priced)!==quoteToken) conflict('Your quote changed. Review the updated total before placing the order');
    if(couponId) await tx.coupon.update({where:{id:couponId},data:{used:{increment:1}}});
    const sellerCommissionBps=commission();
    const order=await tx.order.create({data:{customerId,checkoutKey:key,checkoutFingerprint:fingerprint,address:input.address,...quote,couponId,
      items:{create:cart.items.map(({product,quantity},i)=>({productId:product.id,name:product.name,sku:product.sku,categoryName:product.category.name,quantity,unitPrice:product.price,unitCost:product.cost,unitCostKnown:product.costKnown,sellerSnapshotId:product.sellerId,sellerCommissionBps:product.sellerId?sellerCommissionBps:0,discount:shares[i]}))},
      payments:{create:{method:input.method,amount:quote.total,idempotencyKey:`${customerId}:${key}`}},shipments:{create:shipments}
    },include:orderInclude});
    for(const {product,quantity} of cart.items){
      const result=await tx.product.updateMany({where:{id:product.id,active:true,category:{active:true},stock:{gte:quantity}},data:{stock:{decrement:quantity}}});
      if(!result.count) conflict(`${product.name} is no longer available in that quantity`);
      await tx.inventoryMovement.create({data:{productId:product.id,orderId:order.id,actorId:manual?.operatorId??customerId,quantityDelta:-quantity,reason:'CHECKOUT_RESERVATION'}});
    }
    if(cart.id) await tx.cartItem.deleteMany({where:{cartId:cart.id}});
    await audit(tx,manual?.operatorId??customerId,manual?'SALE_RECORDED':'CHECKOUT','Order',order.id);
    await notifyOrder(tx,order.id,{customer:'Order placed',seller:'New order for your products',operations:'New COD order placed'});
    return {order,created:true};
  }); } catch(e){
    if(e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2002'){
      const prior=await lookup(); if(prior) return replay(prior);
    }
    throw e;
  }
}
export const nextStatus:Partial<Record<OrderStatus,OrderStatus>>={PENDING:'CONFIRMED',CONFIRMED:'PROCESSING',PROCESSING:'SHIPPED',SHIPPED:'DELIVERED'};
type FulfillmentOrder=Prisma.OrderGetPayload<{include:typeof orderInclude}>;
function legacyPackageAmounts(order:FulfillmentOrder){
  const [payment]=order.payments;
  if(order.shipments.length||order.carrier||order.trackingNumber||order.courierShipmentId||order.courierLabelPending||order.courierStatus||order.deliveryIssue||order.deliveryAttempt||order.payments.length!==1||payment.method!=='COD'||payment.status!=='UNPAID'||payment.paidAt||payment.amount!==order.total||!order.items.some(item=>item.sellerSnapshotId))return null;
  const bySeller=new Map<string|null,number>();
  for(const item of order.items)bySeller.set(item.sellerSnapshotId,(bySeller.get(item.sellerSnapshotId)??0)+item.quantity*item.unitPrice-item.discount);
  const groups=[...bySeller].sort(([a],[b])=>(a??'').localeCompare(b??''));
  const net=groups.map(([,amount])=>amount),netTotal=net.reduce((sum,amount)=>sum+amount,0),extraTotal=order.shipping+order.tax;
  if(net.some(amount=>amount<0)||extraTotal<0||netTotal+extraTotal!==order.total)return null;
  const extra=allocate(extraTotal,netTotal?net:net.map(()=>1));
  return groups.map(([sellerId,amount],i)=>({sellerId,collectAmount:amount+extra[i]}));
}
export const canEnableSellerFulfillment=(order:FulfillmentOrder)=>order.status==='PROCESSING'&&legacyPackageAmounts(order)!==null;

async function createLegacyPackages(tx:Prisma.TransactionClient,orderId:string,who:string,groups:NonNullable<ReturnType<typeof legacyPackageAmounts>>){
  const sellerIds=groups.flatMap(({sellerId})=>sellerId?[sellerId]:[]);
  const names=new Map((await tx.user.findMany({where:{id:{in:sellerIds}},select:{id:true,name:true}})).map(user=>[user.id,user.name]));
  await tx.orderShipment.createMany({data:groups.map(({sellerId,collectAmount})=>({orderId,ownerKey:sellerId??'platform',sellerId,sellerName:sellerId?names.get(sellerId)??'Marketplace seller':'ShopEase',collectAmount}))});
  await audit(tx,who,'PACKAGES_CREATED','Order',orderId,{count:groups.length});
}

export async function enableSellerFulfillment(orderId:string,who:string){
  return serial(async tx=>{
    const order=await tx.order.findUnique({where:{id:orderId},include:orderInclude});
    if(!order)missing();
    if(order.status!=='PROCESSING')conflict('Seller fulfillment can only be enabled on processing orders');
    if(order.shipments.length)return order;
    const groups=legacyPackageAmounts(order);
    if(!groups)conflict('This order is not eligible for seller fulfillment. Check its payment and shipment records.');
    await createLegacyPackages(tx,orderId,who,groups);
    const updated=await tx.order.update({where:{id:orderId},data:{updatedAt:new Date()},include:orderInclude});
    await notifyOrder(tx,orderId,{customer:'Package tracking is available',seller:'Your package is ready to pack'});
    return updated;
  });
}
export async function transition(orderId:string,who:string,status:OrderStatus,customerOnly=false){
  return serial(tx=>transitionIn(tx,orderId,who,status,customerOnly));
}
export async function transitionIn(tx:Prisma.TransactionClient,orderId:string,who:string,status:OrderStatus,customerOnly=false,courierVerified=false){
    const order=await tx.order.findFirst({where:{id:orderId,...(customerOnly?{customerId:who}:{})},include:orderInclude});
    if(!order) missing();
    if(status==='CANCELLED'){
      if(order.status==='CANCELLED') return order;
      const allowed=customerOnly?['PENDING','CONFIRMED']:['PENDING','CONFIRMED','PROCESSING'];
      if(!allowed.includes(order.status) || order.payments.some(p=>p.paidAt||(p.method==='CARD_ONLINE'&&p.attempt>0&&p.status==='UNPAID'))) conflict('Only eligible unpaid orders without an open card session can be cancelled');
      if(order.courierLabelPending||order.deliveryIssue||(order.courierShipmentId||order.trackingNumber)&&!courierVerified) conflict('Resolve the shipment in Shipment tracking before releasing stock');
      if(order.shipments.some(s=>s.status!=='PENDING'&&s.status!=='READY'))conflict('A parcel has already been dispatched');
      for(const item of [...order.items].sort((a,b)=>a.productId.localeCompare(b.productId))){
        await tx.product.update({where:{id:item.productId},data:{stock:{increment:item.quantity}}});
        await tx.inventoryMovement.create({data:{productId:item.productId,orderId,actorId:who,quantityDelta:item.quantity,reason:'CANCELLATION_RELEASE'}});
      }
    } else if(customerOnly || nextStatus[order.status]!==status) conflict('Invalid order status transition');
    else if(order.shipments.length&&(status==='SHIPPED'&&order.shipments.some(s=>s.status==='PENDING'||s.status==='READY')||status==='DELIVERED'&&order.shipments.some(s=>s.status!=='DELIVERED')))conflict('Update the individual parcels before advancing this order');
    else if(order.courierLabelPending||order.deliveryIssue||order.courierShipmentId&&!courierVerified) conflict('Resolve or synchronize the shipment in Shipment tracking');
    else if(status==='SHIPPED' && order.payments.some(p=>p.method!=='COD' && !p.paidAt)) conflict('Online payment must be completed before shipping');
    const groups=status==='PROCESSING'?legacyPackageAmounts(order):null;
    if(groups)await createLegacyPackages(tx,orderId,who,groups);
    const updated=await tx.order.update({where:{id:orderId},data:{status,...(status==='CANCELLED'?{reservationExpiresAt:null}:{})},include:orderInclude});
    await audit(tx,who,'STATUS_CHANGED','Order',orderId,{from:order.status,to:status});
    await notifyOrder(tx,orderId,{customer:`Order ${status.toLowerCase()}`,seller:`Order ${status.toLowerCase()}`,...(status==='DELIVERED'?{operations:'Order delivered — confirm COD collection'}:status==='CANCELLED'&&customerOnly?{operations:'Customer cancelled an order'}:{})});
    return updated;
}
export async function capture(orderId:string,who:string,paymentMethod:'COD'|'DEMO_ONLINE',outcome:'success'|'failure'='success'){
  return serial(async tx=>{
    const demo=paymentMethod==='DEMO_ONLINE';
    if(demo && !demoEnabled()) missing();
    const order=await tx.order.findFirst({where:{id:orderId,...(demo?{customerId:who}:{})},include:{payments:true}});
    if(!order) missing();
    const payment=order.payments.find(p=>p.method===paymentMethod);
    if(!payment) conflict('Payment method does not match this order');
    if(payment.paidAt) return payment;
    if(order.status==='CANCELLED' || (!demo && order.status!=='DELIVERED') || (payment.status!=='UNPAID'&&(!demo||payment.status!=='FAILED'))) conflict('Payment cannot be confirmed in the current state');
    if(demo&&outcome==='failure'){
      if(payment.status==='FAILED') return payment;
      const failed=await tx.payment.update({where:{id:payment.id},data:{status:'FAILED',attempt:{increment:1}}});
      await audit(tx,who,'PAYMENT_FAILED','Payment',payment.id,{method:paymentMethod});return failed;
    }
    const paid=await tx.payment.update({where:{id:payment.id},data:{status:'PAID',paidAt:new Date(),reference:`${paymentMethod}-${payment.id}`,attempt:{increment:1}}});
    await audit(tx,who,'PAYMENT_CAPTURED','Payment',paid.id,{method:paymentMethod});
    await notifyOrder(tx,orderId,{customer:'Payment confirmed',seller:'COD payment confirmed',operations:'COD collected — remittance pending'});
    return paid;
  });
}
type Receipt={id:string;paymentIntent:string;amount:number;createdAt:Date};
const refundDraft=z.object({requestKey:checkoutKey,actorId:id,input:refundBody});
export async function refund(paymentId:string,who:string,input:z.infer<typeof refundBody>,providerReceipt?:Receipt,requestKey?:string){
  const stableBody={...input,providerRefundId:undefined,lines:[...input.lines].sort((a,b)=>a.orderItemId.localeCompare(b.orderItemId))};
  const payoutKey=requestKey?`erd-refund-${createHash('sha256').update(JSON.stringify([paymentId,requestKey])).digest('hex')}`:undefined;
  const reservation=payoutKey?`${payoutKey}:${createHash('sha256').update(JSON.stringify(stableBody)).digest('hex')}`:undefined;
  const settle=(receipt?:Receipt)=>serial(async tx=>{
    const payment=await tx.payment.findUnique({where:{id:paymentId},include:{order:{include:{items:{include:{returns:true}}}},refunds:true}});
    if(!payment) missing();
    if(payoutKey){const previous=payment.refunds.find(r=>r.payoutKey?.startsWith(`${payoutKey}:`));if(previous){if(previous.payoutKey!==reservation) conflict('This idempotency key was used for different refund details');return {data:await tx.refund.findUniqueOrThrow({where:{id:previous.id},include:{lines:true}})} as const;}}
    if(payment.pendingRefundKey && payment.pendingRefundKey!==reservation) conflict('A card payout is in progress. Retry the original refund with its original key and details');
    if(!payment.paidAt || !['PAID','PARTIALLY_REFUNDED','REFUNDED'].includes(payment.status)) conflict('Payment has not been captured');
    if(new Set(input.lines.map(l=>l.orderItemId)).size!==input.lines.length) conflict('Duplicate refund line');
    const sum=(key:'shipping'|'tax'|'amount')=>payment.refunds.reduce((total,r)=>total+r[key],0);
    const merchandise=input.lines.reduce((total,l)=>total+l.amount,0);
    const amount=merchandise+input.shipping+input.tax;
    const restored=input.lines.some(l=>l.resalableQuantity>0);
    if(payment.method==='CARD_ONLINE'&&amount>0){
      if(receipt){
        if(payment.pendingProviderRefundId&&payment.pendingProviderRefundId!==receipt.id) conflict('Use the Stripe refund already associated with the pending payout');
        if((input.providerRefundId && receipt.id!==input.providerRefundId) || receipt.paymentIntent!==payment.reference || receipt.amount!==amount || receipt.createdAt<payment.paidAt) conflict('Provide a succeeded Stripe refund for this payment and exact amount');
        const previous=await tx.refund.findUnique({where:{providerRefundId:receipt.id},include:{lines:true}});
        if(previous) conflict('This Stripe refund has already been recorded');
      }else if(!payoutKey || !payment.reference || !cardEnabled()) conflict('Configure Stripe and supply an Idempotency-Key for automatic card refunds');
    }else if(input.providerRefundId) conflict('A Stripe refund ID is only valid for a card payout');
    if((!amount && !restored && !input.returnRequestId) || amount+sum('amount')>payment.amount || input.shipping+sum('shipping')>payment.order.shipping || input.tax+sum('tax')>payment.order.tax) conflict('Refund does not reconcile with the captured amount');
    if(restored && (!input.physicalReturnAccepted || payment.order.status!=='DELIVERED')) conflict('Confirm acceptance of the resalable physical return on a delivered order');
    if(input.returnRequestId){
      const request=await tx.returnRequest.findUnique({where:{id:input.returnRequestId},include:{orderItem:true}});
      if(!request || request.orderItem.orderId!==payment.orderId) missing();
      if(request.status!=='APPROVED' || !input.physicalReturnAccepted || input.lines.some(l=>l.orderItemId!==request.orderItemId || l.resalableQuantity>request.quantity)) conflict('Complete an approved request only after physically receiving its items');
      const item=request.orderItem;
      // Allocate any odd centavos deterministically to the first returned units.
      const net=item.quantity*item.unitPrice-item.discount;
      const limit=Math.floor(net/item.quantity)*request.quantity+Math.min(net%item.quantity,request.quantity);
      if(merchandise>limit) conflict('The merchandise allocation exceeds the approved units');
    }
    for(const line of input.lines){
      const item=payment.order.items.find(i=>i.id===line.orderItemId);
      if(!item || (!line.amount && !line.resalableQuantity) || line.amount+item.returns.reduce((a,r)=>a+r.amount,0)>item.quantity*item.unitPrice-item.discount || line.resalableQuantity+item.returns.reduce((a,r)=>a+r.resalableQuantity,0)>item.quantity) conflict('Refund line exceeds the original sale or returnable quantity');
    }
    if(payment.method==='CARD_ONLINE'&&amount>0&&!receipt&&payment.reference&&payoutKey){
      if(!payment.pendingProviderRefundId&&payment.pendingRefundAt && Date.now()-payment.pendingRefundAt.getTime()>20*3600_000) conflict('Verify the original payout in Stripe, then reconcile with its refund ID');
      if(!payment.pendingRefundDraft) await tx.payment.update({where:{id:paymentId},data:{pendingRefundKey:reservation,pendingRefundAt:payment.pendingRefundAt??new Date(),pendingRefundDraft:refundDraft.parse({actorId:who,requestKey,input:stableBody})}});
      return {prepared:{paymentIntent:payment.reference,amount,key:payoutKey,providerId:payment.pendingProviderRefundId}} as const;
    }
    if(input.returnRequestId) await tx.returnRequest.update({where:{id:input.returnRequestId},data:{status:'COMPLETED'}});
    for(const line of input.lines){
      const item=payment.order.items.find(i=>i.id===line.orderItemId)!;
      if(line.resalableQuantity){
        await tx.product.update({where:{id:item.productId},data:{stock:{increment:line.resalableQuantity}}});
        await tx.inventoryMovement.create({data:{productId:item.productId,orderId:payment.orderId,actorId:who,quantityDelta:line.resalableQuantity,reason:'ACCEPTED_RESALABLE_RETURN'}});
      }
    }
    const result=await tx.refund.create({data:{paymentId,amount,merchandise,shipping:input.shipping,tax:input.tax,reason:input.reason,returnRequestId:input.returnRequestId,providerRefundId:receipt?.id,payoutKey:reservation,refundedAt:receipt?.createdAt,lines:{create:input.lines}} ,include:{lines:true}});
    await tx.payment.update({where:{id:paymentId},data:{status:amount+sum('amount')===payment.amount?'REFUNDED':amount+sum('amount')>0?'PARTIALLY_REFUNDED':'PAID',pendingRefundKey:null,pendingRefundAt:null,pendingRefundDraft:Prisma.DbNull,pendingProviderRefundId:null}});
    await audit(tx,who,'REFUND_APPROVED','Refund',result.id,{amount,physicalReturnAccepted:restored});
    await notifyOrder(tx,payment.orderId,{customer:amount?'Refund recorded':'Return recorded'});
    return {data:result} as const;
  });
  const initial=await settle(providerReceipt);
  if(!initial.prepared) return initial.data;
  const {paymentIntent,amount,key,providerId}=initial.prepared;
  const result=await executeStripeRefund(paymentIntent,amount,key,providerId);
  if(result.state==='failed'){
    await db.payment.updateMany({where:{id:paymentId,pendingRefundKey:reservation},data:{pendingRefundKey:null,pendingRefundAt:null,pendingRefundDraft:Prisma.DbNull,pendingProviderRefundId:null}});
    conflict('Stripe declined the payout. Review the payment before starting a new refund');
  }
  if(result.state==='pending'){
    await db.payment.updateMany({where:{id:paymentId,pendingRefundKey:reservation},data:{pendingProviderRefundId:result.id}});
    throw new Problem(409,'REFUND_PENDING','Stripe is processing this payout. Follow it in Pending card refunds.');
  }
  const settled=await settle(result.receipt);
  if(!settled.data) throw new Error('Expected captured payout to settle');
  return settled.data;
}

export async function recoverRefund(paymentId:string,operatorId?:string,providerRefundId?:string){
  const saved=await db.payment.findUnique({where:{id:paymentId},select:{pendingRefundDraft:true,pendingRefundKey:true}});
  if(!saved?.pendingRefundKey) missing();
  if(!saved.pendingRefundDraft) conflict('This legacy reservation requires the original refund form details and idempotency key');
  const draft=refundDraft.parse(saved.pendingRefundDraft);
  if(providerRefundId){
    const receipt=await verifyStripeRefund(providerRefundId);
    return refund(paymentId,operatorId??draft.actorId,{...draft.input,providerRefundId},receipt,draft.requestKey);
  }
  return refund(paymentId,operatorId??draft.actorId,draft.input,undefined,draft.requestKey);
}

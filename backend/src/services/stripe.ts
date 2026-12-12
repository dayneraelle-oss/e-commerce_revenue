import {createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import type {Payment} from '@prisma/client';
import {audit,conflict,db,missing,Problem,serial} from '../core';
import {cardEnabled} from './provider-config';

const sessionSchema=z.object({id:z.string().startsWith('cs_'),url:z.string().url().nullish(),client_reference_id:z.string().nullish(),metadata:z.record(z.string()).nullish(),mode:z.string().nullish(),status:z.string().nullish(),payment_status:z.string().nullish(),amount_total:z.number().nullable(),currency:z.string().nullable(),payment_intent:z.string().nullable()});
const refundSchema=z.object({id:z.string(),status:z.string().nullable(),payment_intent:z.string().nullable(),currency:z.string(),amount:z.number().int(),created:z.number().int()});
const eventSchema=z.object({type:z.string(),created:z.number().int(),data:z.object({object:z.unknown()})});

async function stripe(path:string,body?:URLSearchParams,key?:string){
  if(!cardEnabled()) throw new Problem(503,'CARD_DISABLED','Card processing is not configured');
  try{
    const response=await fetch(`https://api.stripe.com/v1${path}`,{method:body?'POST':'GET',body,headers:{Authorization:`Bearer ${process.env.STRIPE_SECRET_KEY}`, ...(key?{'Idempotency-Key':key}:{})},signal:AbortSignal.timeout(12000),redirect:'error'});
    if(response.ok) return await response.json() as unknown;
    if(!body&&response.status===404) missing();
  }catch(e){if(e instanceof Problem) throw e;}
  throw new Problem(502,'PAYMENT_PROVIDER','The payment provider could not complete this request; retry later');
}

export async function startCardCheckout(orderId:string,customerId:string,origin:string){
  if(!cardEnabled()) missing();
  const payment=await serial(async tx=>{
    const order=await tx.order.findFirst({where:{id:orderId,customerId},include:{payments:true}});
    if(!order) missing();
    const p=order.payments.find(p=>p.method==='CARD_ONLINE');
    if(!p||p.paidAt||order.status==='CANCELLED') conflict('This order cannot start a card payment');
    if(order.reservationExpiresAt&&order.reservationExpiresAt<=new Date()) conflict('The stock reservation has ended. Check the order for its final status');
    if(p.status==='UNPAID'&&p.attempt>0) return p;
    if(p.status!=='UNPAID'&&p.status!=='FAILED') conflict('Card payment is not retryable');
    return tx.payment.update({where:{id:p.id},data:{status:'UNPAID',attempt:{increment:1},providerSessionId:null}});
  });
  const session=await loadSession(payment,origin);
  if(session.status==='expired'){
    await applyCardEvent(session,'checkout.session.expired',new Date());
    conflict('The payment session expired. Start a new attempt');
  }
  if(!session.url||session.status!=='open'||new URL(session.url).origin!=='https://checkout.stripe.com') conflict('This session is closed. Refresh the order to check payment status');
  return {url:session.url};
}

async function loadSession(payment:Payment,origin:string){
  if(!payment.providerSessionId&&Date.now()-payment.updatedAt.getTime()>20*3600_000) conflict('This card attempt needs reconciliation before it can be retried');
  const orderId=payment.orderId;
  const body=new URLSearchParams({mode:'payment','payment_method_types[0]':'card',client_reference_id:payment.id,'metadata[attempt]':String(payment.attempt),success_url:`${origin}/orders/${orderId}?payment=checking`,cancel_url:`${origin}/orders/${orderId}?payment=cancelled`,'line_items[0][price_data][currency]':'php','line_items[0][price_data][unit_amount]':String(payment.amount),'line_items[0][price_data][product_data][name]':`Order ${orderId.slice(0,8)}`,'line_items[0][quantity]':'1'});
  const session=sessionSchema.parse(await (payment.providerSessionId?stripe(`/checkout/sessions/${encodeURIComponent(payment.providerSessionId)}`):stripe('/checkout/sessions',body,`erd-payment-${payment.id}-${payment.attempt}`)));
  if(session.client_reference_id!==payment.id||session.metadata?.attempt!==String(payment.attempt)||session.mode!=='payment'||session.amount_total!==payment.amount||session.currency!=='php') conflict('Stripe returned a mismatched session');
  await db.payment.updateMany({where:{id:payment.id,attempt:payment.attempt,status:'UNPAID',providerSessionId:null},data:{providerSessionId:session.id}});
  return session;
}

export async function expireCardAttempt(payment:Payment,origin:string,suppliedSessionId?:string){
  if(suppliedSessionId&&payment.providerSessionId&&suppliedSessionId!==payment.providerSessionId) conflict('The supplied session does not match the recorded session');
  let session=await loadSession(suppliedSessionId?{...payment,providerSessionId:suppliedSessionId}:payment,origin);
  if(session.status==='open') session=sessionSchema.parse(await stripe(`/checkout/sessions/${encodeURIComponent(session.id)}/expire`,new URLSearchParams(),`erd-expire-${payment.id}-${payment.attempt}`));
  if(session.status==='expired') await applyCardEvent(session,'checkout.session.expired',new Date());
  if(session.status==='complete'&&session.payment_status==='paid'&&session.payment_intent){
    const charge=z.object({id:z.string(),payment_intent:z.string(),currency:z.literal('php'),amount_captured:z.number().int(),created:z.number().int(),paid:z.literal(true),captured:z.literal(true)});
    const intent=z.object({id:z.string(),status:z.literal('succeeded'),latest_charge:charge}).parse(await stripe(`/payment_intents/${encodeURIComponent(session.payment_intent)}?expand%5B%5D=latest_charge`));
    if(intent.id!==session.payment_intent||intent.latest_charge.payment_intent!==intent.id||intent.latest_charge.amount_captured!==payment.amount) conflict('Stripe charge does not match the expected payment');
    await applyCardEvent(session,'checkout.session.completed',new Date(intent.latest_charge.created*1000));
  }
}

async function applyCardEvent(session:z.infer<typeof sessionSchema>,type:string,occurredAt:Date){
  const ref=z.string().uuid().safeParse(session.client_reference_id);
  if(!ref.success) return;
  await serial(async tx=>{
    const p=await tx.payment.findUnique({where:{id:ref.data},include:{order:true}});
    if(!p || p.method!=='CARD_ONLINE'||p.paidAt||p.order.status==='CANCELLED'||p.attempt<1||session.metadata?.attempt!==String(p.attempt)||(p.providerSessionId && p.providerSessionId!==session.id)) return;
    if(session.mode!=='payment'||session.amount_total!==p.amount||session.currency!=='php') conflict('Stripe event does not match the expected order amount');
    if(type==='checkout.session.completed'&&session.payment_status==='paid'&&session.payment_intent){
      await tx.payment.update({where:{id:p.id},data:{status:'PAID',paidAt:occurredAt,reference:session.payment_intent,providerSessionId:session.id}});
      await tx.order.update({where:{id:p.orderId},data:{reservationExpiresAt:null}});
      await audit(tx,p.order.customerId,'CARD_PAYMENT_CAPTURED','Payment',p.id);
      await tx.notification.create({data:{userId:p.order.customerId,orderId:p.orderId,title:'Card payment confirmed'}});
    }else if(type==='checkout.session.expired'&&p.status==='UNPAID'&&session.status==='expired'){
      await tx.payment.update({where:{id:p.id},data:{status:'FAILED',providerSessionId:session.id}});
      await audit(tx,p.order.customerId,'CARD_SESSION_EXPIRED','Payment',p.id);
      await tx.notification.create({data:{userId:p.order.customerId,orderId:p.orderId,title:'Card payment expired'}});
    }
  });
}

export async function stripeWebhook(raw:Buffer,signature?:string){
  const secret=process.env.STRIPE_WEBHOOK_SECRET;
  if(!cardEnabled()||!secret) missing();
  const parts=(signature??'').split(',');const stamp=parts.find(x=>x.startsWith('t='))?.slice(2)??'';
  const expected=createHmac('sha256',secret).update(`${stamp}.`).update(raw).digest();
  if(!/^\d{1,12}$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>300||!parts.some(p=>/^v1=[a-f0-9]{64}$/.test(p)&&timingSafeEqual(expected,Buffer.from(p.slice(3),'hex')))) throw new Problem(400,'SIGNATURE','Invalid webhook signature');
  let payload:unknown;try{payload=JSON.parse(raw.toString('utf8'));}catch{throw new Problem(400,'INVALID_BODY','Invalid webhook payload');}
  const event=eventSchema.parse(payload);
  if(['checkout.session.completed','checkout.session.expired'].includes(event.type)) await applyCardEvent(sessionSchema.parse(event.data.object),event.type,new Date(event.created*1000));
}
export async function verifyStripeRefund(refundId:string){
  const r=refundSchema.parse(await stripe(`/refunds/${encodeURIComponent(refundId)}`));
  if(r.status!=='succeeded'||r.currency!=='php'||!r.payment_intent) conflict('The Stripe refund is not a succeeded PHP refund');
  return {id:r.id,paymentIntent:r.payment_intent,amount:r.amount,createdAt:new Date(r.created*1000)};
}
export async function executeStripeRefund(paymentIntent:string,amount:number,key:string,providerId?:string|null){
  const body=new URLSearchParams({payment_intent:paymentIntent,amount:String(amount),'metadata[erd_payout_key]':key});
  const r=refundSchema.parse(await (providerId?stripe(`/refunds/${encodeURIComponent(providerId)}`):stripe('/refunds',body,key)));
  if(r.payment_intent!==paymentIntent||r.amount!==amount||r.currency!=='php') conflict('Stripe returned a mismatched refund');
  if(r.status==='failed'||r.status==='canceled') return {state:'failed'} as const;
  if(r.status!=='succeeded') return {state:'pending',id:r.id} as const;
  return {state:'succeeded',receipt:{id:r.id,paymentIntent,amount,createdAt:new Date(r.created*1000)}} as const;
}

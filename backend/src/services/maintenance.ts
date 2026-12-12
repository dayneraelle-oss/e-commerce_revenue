import {conflict,db,missing,Problem} from '../core';
import {recoverRefund,transition} from './commerce';
import {cardEnabled} from './provider-config';
import {expireCardAttempt} from './stripe';

let orderCursor:string|undefined,refundCursor:string|undefined;
export async function reconcileExpiredOrder(orderId:string,operatorId?:string,providerSessionId?:string){
  const order=await db.order.findFirst({where:{id:orderId,reservationExpiresAt:{lte:new Date()},status:{in:['PENDING','CONFIRMED','PROCESSING']}},include:{payments:true}});
  if(!order) missing();
  const payment=order.payments.find(p=>p.method==='CARD_ONLINE');
  if(!payment||payment.paidAt) conflict('The order does not have an unpaid card reservation');
  if(payment.attempt>0&&payment.status==='UNPAID'){
    if(!cardEnabled()) conflict('Stripe must be configured to verify an outstanding card session');
    await expireCardAttempt(payment,process.env.FRONTEND_ORIGIN??'http://localhost:5173',providerSessionId);
  }
  const current=await db.payment.findUnique({where:{id:payment.id}});
  if(current&&!current.paidAt&&(!current.attempt||current.status==='FAILED')){
    await transition(order.id,operatorId??order.customerId,'CANCELLED');
    return {status:'CANCELLED'};
  }
  if(current?.paidAt) return {status:'PAID'};
  conflict('Stripe has not confirmed an expired or paid session; the reservation is still held');
}

export async function reconcileCardOperations(){
  const orders=await db.order.findMany({where:{reservationExpiresAt:{lte:new Date()},id:{gt:orderCursor},status:{in:['PENDING','CONFIRMED','PROCESSING']}},select:{id:true},orderBy:{id:'asc'},take:20});
  orderCursor=orders.length===20?orders.at(-1)?.id:undefined;
  for(const order of orders){
    try{await reconcileExpiredOrder(order.id);}
    catch(error){if(!(error instanceof Problem&&error.code==='NOT_FOUND'))console.warn('Card reservation reconciliation deferred',{orderId:order.id,code:error instanceof Problem?error.code:undefined});}
  }
  if(!cardEnabled())return;
  const payouts=await db.payment.findMany({where:{pendingRefundAt:{not:null},id:{gt:refundCursor},OR:[{pendingProviderRefundId:{not:null}},{pendingRefundAt:{gte:new Date(Date.now()-20*3600_000)}}]},select:{id:true},orderBy:{id:'asc'},take:20});
  refundCursor=payouts.length===20?payouts.at(-1)?.id:undefined;
  for(const {id} of payouts){
    try{await recoverRefund(id);}
    catch(error){if(!(error instanceof Problem&&['REFUND_PENDING','NOT_FOUND'].includes(error.code)))console.warn('Card refund reconciliation deferred',{paymentId:id,code:error instanceof Problem?error.code:undefined});}
  }
}

export function startMaintenance(){
  let running:Promise<void>|undefined;
  const timer=setInterval(()=>{if(!running) running=reconcileCardOperations().catch(()=>console.error('Card maintenance failed')).finally(()=>{running=undefined;});},60_000);
  timer.unref();
  return async()=>{clearInterval(timer);await running;};
}

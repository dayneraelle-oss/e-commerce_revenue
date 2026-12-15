import {z} from 'zod';
import {audit,conflict,db,id,missing,Problem,serial,text} from '../core';
import {transitionIn} from './commerce';
import {notifyOrder} from './order-notifications';

const shipment=z.object({id:text,carrier:text.max(80),trackingNumber:text.max(120),labelUrl:z.string().url().refine(url=>new URL(url).protocol==='https:'&&!new URL(url).username&&!new URL(url).password).nullish(),status:z.enum(['LABEL_CREATED','IN_TRANSIT','DELIVERED','EXCEPTION','FAILED','REFUSED','RETURNING','RETURNED','VOIDED'])});
function config(){
  if(!process.env.COD_COURIER_URL||!process.env.COD_COURIER_TOKEN)return;
  const url=new URL(process.env.COD_COURIER_URL);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw new Error('COD_COURIER_URL must be HTTPS without credentials');
  return {base:url.href.replace(/\/+$/,''),token:process.env.COD_COURIER_TOKEN};
}
async function gateway(path:string,body?:{orderId:string;[k:string]:unknown},operation?:string){
  const settings=config();if(!settings)throw new Problem(503,'COURIER_DISABLED','Configure the COD courier gateway first');
  try{
    const result=await fetch(settings.base+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(8000),redirect:'error',headers:{Authorization:`Bearer ${settings.token}`,...(body?{'Content-Type':'application/json','Idempotency-Key':`erd-cod-${body.orderId}${operation?`-${operation}`:''}`}:{})},body:body?JSON.stringify(body):undefined});
    if(result.ok)return shipment.parse(await result.json());
  }catch{}
  throw new Problem(502,'COURIER_GATEWAY','The courier did not confirm the shipment');
}
export async function checkCourierShipment(shipmentId:string){
  const result=await gateway(`/shipments/${encodeURIComponent(shipmentId)}`);
  if(result.id!==shipmentId)conflict('The courier returned a different shipment');
  return {carrier:result.carrier,status:result.status};
}
export async function labelShipment(orderId:string,operator:string){
  if(!config())throw new Problem(503,'COURIER_DISABLED','Configure the COD courier gateway first');
  const o=await serial(async tx=>{
    const order=await tx.order.findUnique({where:{id:orderId},include:{payments:true,_count:{select:{shipments:true}}}});if(!order)missing();
    if(order._count.shipments)conflict('Use individual package tracking for this order');
    if(order.status!=='PROCESSING'||order.deliveryIssue||!order.payments.some(p=>p.method==='COD'&&!p.paidAt))conflict('Prepare a processing COD order first');
    if(!order.courierShipmentId){
      if(order.trackingNumber)conflict('Remove the existing shipment before requesting a new label');
      if(!order.courierLabelPending)await tx.order.update({where:{id:orderId},data:{courierLabelPending:true}});
    }
    return order;
  });
  if(o.courierShipmentId)return {labelUrl:o.courierLabelUrl,trackingNumber:o.trackingNumber};
  const result=await gateway('/shipments',{orderId,currency:'PHP',collectAmount:o.total,address:o.address});
  return serial(async tx=>{
    const current=await tx.order.findUniqueOrThrow({where:{id:orderId}});
    if(current.courierShipmentId)return {labelUrl:current.courierLabelUrl,trackingNumber:current.trackingNumber};
    if(current.status!=='PROCESSING'||current.trackingNumber)conflict('Order or tracking changed during label creation; check the courier before dispatch');
    await tx.order.update({where:{id:orderId},data:{courierLabelPending:false,courierShipmentId:result.id,courierLabelUrl:result.labelUrl,carrier:result.carrier,trackingNumber:result.trackingNumber,courierStatus:result.status}});
    await audit(tx,operator,'COURIER_LABEL_CREATED','Order',orderId);
    await tx.notification.create({data:{userId:o.customerId,orderId,title:'Shipment tracking updated'}});
    return {labelUrl:result.labelUrl??null,trackingNumber:result.trackingNumber};
  });
}
export async function syncShipment(orderId:string,operator?:string){
  const o=await db.order.findUnique({where:{id:orderId}});if(!o?.courierShipmentId)missing();
  const result=await gateway(`/shipments/${encodeURIComponent(o.courierShipmentId)}`);
  if(result.id!==o.courierShipmentId||result.trackingNumber!==o.trackingNumber)conflict('Courier returned a different shipment');
  await serial(async tx=>{
    let current=await tx.order.findUniqueOrThrow({where:{id:orderId}});
    if(!['PROCESSING','SHIPPED'].includes(current.status)||current.courierShipmentId!==result.id||current.deliveryAttempt!==o.deliveryAttempt||current.courierCheckedAt?.getTime()!==o.courierCheckedAt?.getTime())return;
    const issue=result.status==='EXCEPTION'?'FAILED':['FAILED','REFUSED','RETURNING','RETURNED'].includes(result.status)?result.status:null;
    const terminal=['RETURNED','RETURNING'].includes(current.deliveryIssue??'');
    const nextIssue=terminal&&issue!=='RETURNED'?current.deliveryIssue:issue??current.deliveryIssue;
    current=await tx.order.update({where:{id:orderId},data:{courierStatus:result.status,courierCheckedAt:new Date(),deliveryIssue:nextIssue}});
    if(nextIssue&&nextIssue!==o.deliveryIssue){
      await audit(tx,operator??o.customerId,'COURIER_DELIVERY_EXCEPTION','Order',orderId,{issue:nextIssue});
      await notifyOrder(tx,orderId,{customer:'Delivery needs attention',seller:'Delivery needs attention',operations:'Courier reported a delivery exception'});
    }
    if(nextIssue)return;
    if(current.status==='PROCESSING'&&['IN_TRANSIT','DELIVERED'].includes(result.status))current=await transitionIn(tx,orderId,operator??o.customerId,'SHIPPED',false,true);
    if(current.status==='SHIPPED'&&result.status==='DELIVERED')await transitionIn(tx,orderId,operator??o.customerId,'DELIVERED',false,true);
  });
  return {status:result.status};
}
export const shipmentAction=z.discriminatedUnion('action',[
  z.object({action:z.literal('VOID'),reason:text}).strict(),
  z.object({action:z.literal('ISSUE'),issue:z.enum(['FAILED','REFUSED','RETURNING']),reason:text}).strict(),
  z.object({action:z.literal('RETRY'),reason:text}).strict(),
  z.object({action:z.literal('RECEIVE'),reason:text,physicalReceipt:z.literal(true),items:z.array(z.object({id,quantity:z.number().int().min(0).max(99)}).strict()).max(40)}).strict(),
]);

export async function manageShipment(orderId:string,operator:string,input:z.infer<typeof shipmentAction>){
  const existing=await db.order.findUnique({where:{id:orderId},include:{_count:{select:{shipments:true}}}});if(!existing)missing();
  if(existing._count.shipments)conflict('Use individual package tracking for this order');
  if(existing.status==='CANCELLED'&&((input.action==='VOID'&&existing.courierStatus==='VOIDED')||(input.action==='RECEIVE'&&existing.deliveryIssue==='RETURNED')))return existing;
  if(existing.courierLabelPending)conflict('Resolve the pending label request before changing the shipment');
  if(input.action==='VOID'&&(existing.status!=='PROCESSING'||!existing.trackingNumber||existing.deliveryIssue||existing.courierShipmentId&&!['LABEL_CREATED','VOIDED'].includes(existing.courierStatus??'')))conflict('Only an undispatched shipment can be voided');
  if(input.action==='RETRY'&&(!['PROCESSING','SHIPPED'].includes(existing.status)||!['FAILED','REFUSED'].includes(existing.deliveryIssue??'')))conflict('Only a failed or refused delivery can be retried');
  let remote:Awaited<ReturnType<typeof gateway>>|undefined;
  if(existing.courierShipmentId&&(input.action==='VOID'||input.action==='RETRY')){
    const action=input.action==='VOID'?'void':'retry';
    remote=await gateway(`/shipments/${encodeURIComponent(existing.courierShipmentId)}/${action}`,{orderId},`${action}-${existing.deliveryAttempt}`);
    if(remote.id!==existing.courierShipmentId||remote.trackingNumber!==existing.trackingNumber||(action==='void'?remote.status!=='VOIDED':!['LABEL_CREATED','IN_TRANSIT'].includes(remote.status)))conflict('The courier did not confirm this shipment action');
  }
  return serial(async tx=>{
    const o=await tx.order.findUniqueOrThrow({where:{id:orderId},include:{payments:true,items:true}});
    if(o.status==='CANCELLED'&&((input.action==='VOID'&&o.courierStatus==='VOIDED')||(input.action==='RECEIVE'&&o.deliveryIssue==='RETURNED')))return o;
    if(o.courierLabelPending||!['PROCESSING','SHIPPED'].includes(o.status)||o.payments.some(p=>p.paidAt||p.method!=='COD'))conflict('Only an unpaid active COD shipment can be changed');
    if(o.status!==existing.status||o.deliveryAttempt!==existing.deliveryAttempt||o.deliveryIssue!==existing.deliveryIssue||o.courierShipmentId!==existing.courierShipmentId||o.trackingNumber!==existing.trackingNumber)conflict('Shipment changed; reload before trying again');
    if(input.action==='VOID'){
      await tx.order.update({where:{id:orderId},data:{courierStatus:'VOIDED',courierLabelUrl:null}});
      const cancelled=await transitionIn(tx,orderId,operator,'CANCELLED',false,true);
      await audit(tx,operator,'SHIPMENT_VOIDED','Order',orderId,{reason:input.reason});return cancelled;
    }
    if(input.action==='ISSUE'&&(o.status!=='SHIPPED'||o.courierShipmentId||o.deliveryIssue==='RETURNING'&&input.issue!=='RETURNING'))conflict('Record exceptions only on manually tracked shipments in progress');
    if(input.action==='RECEIVE'){
      if(!o.deliveryIssue||o.courierShipmentId&&o.deliveryIssue!=='RETURNED')conflict('Resolve the delivery exception and confirm that the courier returned the parcel');
      if(new Set(input.items.map(i=>i.id)).size!==input.items.length||input.items.some(i=>!o.items.some(row=>row.id===i.id&&i.quantity<=row.quantity)))conflict('Resalable quantities must match this order');
      await tx.order.update({where:{id:orderId},data:{status:'CANCELLED',deliveryIssue:'RETURNED',courierLabelUrl:null}});
      for(const line of [...o.items].sort((a,b)=>a.productId.localeCompare(b.productId))){
        const quantity=input.items.find(item=>item.id===line.id)?.quantity??0;if(!quantity)continue;
        await tx.product.update({where:{id:line.productId},data:{stock:{increment:quantity}}});
        await tx.inventoryMovement.create({data:{orderId,productId:line.productId,actorId:operator,quantityDelta:quantity,reason:'UNDELIVERED_PARCEL_RECEIVED'}});
      }
    }else await tx.order.update({where:{id:orderId},data:input.action==='ISSUE'?{deliveryIssue:input.issue}:{deliveryIssue:null,deliveryAttempt:{increment:1},courierStatus:remote?.status,courierCheckedAt:new Date()}});
    const title=input.action==='RECEIVE'?'Undelivered parcel received; order closed':input.action==='RETRY'?'Delivery retry arranged':'Delivery needs attention';
    await audit(tx,operator,`SHIPMENT_${input.action}`,'Order',orderId,input);
    await notifyOrder(tx,orderId,{customer:title,seller:title,operations:title});
    return tx.order.findUniqueOrThrow({where:{id:orderId}});
  });
}
export async function syncOpenShipments(){
  if(!config())return;
  const records=await db.order.findMany({where:{courierShipmentId:{not:null},status:{in:['PROCESSING','SHIPPED']},OR:[{courierCheckedAt:null},{courierCheckedAt:{lt:new Date(Date.now()-5*60_000)}}]},orderBy:[{courierCheckedAt:{sort:'asc',nulls:'first'}},{id:'asc'}],select:{id:true},take:10});
  for(const o of records){
    try{await syncShipment(o.id);}catch{await db.order.update({where:{id:o.id},data:{courierCheckedAt:new Date(),courierStatus:'SYNC_FAILED'}});console.warn('Courier sync deferred',{orderId:o.id});}
  }
}

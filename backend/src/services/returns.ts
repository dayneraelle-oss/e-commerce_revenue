import {z} from 'zod';
import {audit,conflict,id,missing,quantity,serial,text} from '../core';
import {notifyOrder} from './order-notifications';

export const returnInput=z.object({orderItemId:id,quantity,reason:text}).strict();
export const returnDecision=z.object({status:z.enum(['APPROVED','REJECTED']),decisionNote:text}).strict();

export async function requestReturn(customerId:string,orderId:string,input:z.infer<typeof returnInput>){
  return serial(async tx=>{
    const item=await tx.orderItem.findFirst({where:{id:input.orderItemId,orderId,order:{customerId}},include:{order:{include:{payments:true}},returnRequests:{where:{status:{in:['REQUESTED','APPROVED']}}},returns:{include:{refund:true}}}});
    if(!item) missing();
    if(item.order.status!=='DELIVERED'||!item.order.payments.some(p=>p.paidAt)) conflict('Returns are available for delivered, paid orders');
    const allocated=await tx.returnRequest.aggregate({where:{orderItemId:item.id,status:{not:'REJECTED'}},_sum:{quantity:true}});
    const manualRestocks=item.returns.filter(r=>!r.refund.returnRequestId).reduce((n,r)=>n+r.resalableQuantity,0);
    if((allocated._sum.quantity??0)+manualRestocks+input.quantity>item.quantity) conflict('Return quantity exceeds available units');
    const data=await tx.returnRequest.create({data:input});
    await audit(tx,customerId,'RETURN_REQUESTED','ReturnRequest',data.id);
    await notifyOrder(tx,orderId,{customer:'Return request received',operations:'New return request needs review'});return data;
  });
}
export async function decideReturn(who:string,requestId:string,input:z.infer<typeof returnDecision>){
  return serial(async tx=>{
    const request=await tx.returnRequest.findUnique({where:{id:requestId},include:{orderItem:{select:{orderId:true}}}});
    if(!request) missing();
    if(request.status!=='REQUESTED') conflict('This request has already been reviewed');
    const data=await tx.returnRequest.update({where:{id:requestId},data:input});
    await audit(tx,who,`RETURN_${data.status}`,'ReturnRequest',data.id);
    await notifyOrder(tx,request.orderItem.orderId,{customer:`Return request ${data.status.toLowerCase()}`});return data;
  });
}

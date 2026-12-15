import {createHash,timingSafeEqual} from 'node:crypto';
import {db} from '../core';
import {emailConfigured} from './email';

export function monitorAuthorized(header:string|undefined){
  const token=process.env.OPERATIONS_MONITOR_TOKEN;
  if(!token||token.length<32||!header?.startsWith('Bearer '))return false;
  const hash=(value:string)=>createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(header.slice(7)),hash(token));
}
export async function operationsHealth(){
  const hours=(n:number)=>new Date(Date.now()-n*3_600_000);
  const channels:string[]=[];
  if(emailConfigured('order'))channels.push('EMAIL');
  if(process.env.TWILIO_ACCOUNT_SID&&process.env.TWILIO_AUTH_TOKEN&&process.env.TWILIO_FROM)channels.push('SMS');
  const [unpaidDelivered,overdueRemittances,deliveryFailures,courierExceptions,staleCourierUpdates]=await Promise.all([
    db.payment.count({where:{method:'COD',paidAt:null,order:{status:'DELIVERED',updatedAt:{lt:hours(24)}}}}),
    db.payment.count({where:{method:'COD',paidAt:{lt:hours(168)},remittance:{is:null}}}),
    db.notificationDelivery.count({where:{channel:{in:channels},sentAt:null,OR:[{attempts:{gte:6}},{notification:{createdAt:{lt:hours(2)}}}]}}),
    db.order.count({where:{status:{in:['PROCESSING','SHIPPED']},OR:[{deliveryIssue:{not:null}},{courierStatus:{in:['EXCEPTION','SYNC_FAILED']}},{courierLabelPending:true,updatedAt:{lt:hours(1)}},{shipments:{some:{status:{in:['FAILED','REFUSED','RETURNING','RETURNED']}}}}]}}),
    db.order.count({where:{courierShipmentId:{not:null},status:{in:['PROCESSING','SHIPPED']},OR:[{courierCheckedAt:{lt:hours(2)}},{courierCheckedAt:null,updatedAt:{lt:hours(2)}}]}}),
  ]);
  return {unpaidDelivered,overdueRemittances,deliveryFailures,courierExceptions,staleCourierUpdates};
}

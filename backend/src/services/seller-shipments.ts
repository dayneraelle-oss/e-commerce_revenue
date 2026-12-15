import type {OrderShipment,ShipmentStatus} from '@prisma/client';
import {z} from 'zod';
import {audit,conflict,missing,serial,shipmentSelect,text} from '../core';
import {transitionIn} from './commerce';
import {notifyOrder} from './order-notifications';

export const sellerShipmentAction=z.discriminatedUnion('action',[
  z.object({action:z.literal('READY')}).strict(),
  z.object({action:z.literal('DISPATCH'),carrier:text.max(80),trackingNumber:text.max(120)}).strict(),
]);
export const staffShipmentAction=z.union([sellerShipmentAction,z.discriminatedUnion('action',[
  z.object({action:z.literal('DELIVERED'),reference:text}).strict(),
  z.object({action:z.literal('EXCEPTION'),status:z.enum(['FAILED','REFUSED','RETURNING','RETURNED']),reference:text}).strict(),
  z.object({action:z.literal('RETRY'),reference:text}).strict(),
  z.object({action:z.literal('LOCATION'),location:text.max(120)}).strict(),
])]);

const title:Record<ShipmentStatus,string>={PENDING:'Package awaiting preparation',READY:'Package packed',SHIPPED:'Package handed to courier',DELIVERED:'Package delivered',FAILED:'Package delivery unsuccessful',REFUSED:'Package delivery refused',RETURNING:'Package returning to sender',RETURNED:'Package returned to sender'};
const exceptionFrom:Partial<Record<ShipmentStatus,ShipmentStatus[]>>={SHIPPED:['FAILED','REFUSED','RETURNING','RETURNED'],FAILED:['RETURNING','RETURNED'],REFUSED:['RETURNING','RETURNED'],RETURNING:['RETURNED']};

export async function updateSellerShipment(orderId:string,shipmentId:string,who:string,scope:'seller'|'staff',input:z.infer<typeof staffShipmentAction>){
  return serial(async tx=>{
    const row=await tx.orderShipment.findFirst({where:{id:shipmentId,orderId,...(scope==='seller'?{sellerId:who}:{})},include:{order:{select:{status:true,customerId:true}}}});
    if(!row)missing();
    if(!['PROCESSING','SHIPPED'].includes(row.order.status))conflict('This order is not open for shipment updates');
    const packing=input.action==='READY'||input.action==='DISPATCH';
    if(scope==='seller'&&!packing||scope==='staff'&&packing&&row.sellerId)conflict('The seller packs and dispatches this package; staff verify delivery');
    if(input.action==='LOCATION'){
      if(!['SHIPPED','RETURNING'].includes(row.status))conflict('Record a location only while the package is in transit or returning');
      const updated=await tx.orderShipment.update({where:{id:row.id},data:{lastLocation:input.location,locationRecordedAt:new Date()},select:shipmentSelect});
      await audit(tx,who,'PACKAGE_LOCATION_UPDATED','OrderShipment',row.id,{orderId,location:input.location});
      return updated;
    }
    let data:Pick<OrderShipment,'status'> & Partial<Pick<OrderShipment,'carrier'|'trackingNumber'>>;
    if(input.action==='READY'&&row.status==='PENDING')data={status:'READY'};
    else if(input.action==='DISPATCH'&&row.status==='READY')data={status:'SHIPPED',carrier:input.carrier,trackingNumber:input.trackingNumber};
    else if(input.action==='DELIVERED'&&row.status==='SHIPPED')data={status:'DELIVERED'};
    else if(input.action==='EXCEPTION'&&exceptionFrom[row.status]?.includes(input.status))data={status:input.status};
    else if(input.action==='RETRY'&&['FAILED','REFUSED'].includes(row.status))data={status:'SHIPPED'};
    else conflict('This package cannot make that shipment transition');
    const updated=await tx.orderShipment.update({where:{id:row.id},data,select:shipmentSelect});
    const statuses=await tx.orderShipment.findMany({where:{orderId},select:{status:true}});
    if(row.order.status==='PROCESSING'&&statuses.every(s=>s.status!=='PENDING'&&s.status!=='READY'))await transitionIn(tx,orderId,who,'SHIPPED');
    if(statuses.every(s=>s.status==='DELIVERED'))await transitionIn(tx,orderId,who,'DELIVERED');
    const message=`${input.action==='RETRY'?'Package delivery retry arranged':title[data.status]} · ${row.sellerName}`;
    await audit(tx,who,'PACKAGE_UPDATED','OrderShipment',row.id,{orderId,from:row.status,to:data.status,...input});
    await notifyOrder(tx,orderId,{customer:message,...(input.action==='EXCEPTION'?{operations:message}:{})});
    if(scope==='staff'&&row.sellerId)await tx.notification.create({data:{userId:row.sellerId,orderId,title:message,forSeller:true}});
    return updated;
  });
}

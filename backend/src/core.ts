import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { Request } from 'express';

export const db = new PrismaClient();
export class Problem extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export function missing(): never { throw new Problem(404, 'NOT_FOUND', 'Resource not found'); }
export function conflict(message: string): never { throw new Problem(409, 'CONFLICT', message); }
export const id = z.string().uuid();
export const text = z.string().trim().min(1).max(200);
export const money = z.number().int().min(0).max(100_000_000);
export const positiveMoney = money.min(1);
export const quantity = z.number().int().min(1).max(99);
export const status = z.enum(['PENDING','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED']);
export const method = z.enum(['COD','DEMO_ONLINE','CARD_ONLINE']);
export const page = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), search: text.optional() });
export const paging = (p: z.infer<typeof page>) => ({skip:(p.page-1)*p.limit,take:p.limit});
export const meta = (p: z.infer<typeof page>, total: number) => ({page:p.page,limit:p.limit,total});
export const param = (r: Request) => id.parse(r.params.id);
export const person = {id:true,email:true,name:true,role:true,active:true,createdAt:true} as const;
export const photoSelect={select:{id:true,updatedAt:true}} as const;
export const publicProduct = {id:true,sku:true,name:true,description:true,price:true,stock:true,imageUrl:true,videoUrl:true,photo:photoSelect,active:true,categoryId:true,category:{select:{id:true,name:true,active:true}},seller:{select:{id:true,name:true}}} as const;
export const shipmentSelect={id:true,sellerId:true,sellerName:true,collectAmount:true,status:true,carrier:true,trackingNumber:true,lastLocation:true,locationRecordedAt:true,updatedAt:true} as const;
export const orderInclude = {items:{include:{returnRequests:{orderBy:{createdAt:'desc' as const}}}},payments:{include:{refunds:{include:{lines:true}}}},shipments:{select:shipmentSelect,orderBy:{ownerKey:'asc'}}} as const;
type PrivatePayment={idempotencyKey:string;providerSessionId:string|null;pendingRefundKey:string|null;pendingRefundAt:Date|null;pendingRefundDraft:Prisma.JsonValue;pendingProviderRefundId:string|null};
export function customerPayment<T extends PrivatePayment>(payment:T){
  const {idempotencyKey,providerSessionId,pendingRefundKey,pendingRefundAt,pendingRefundDraft,pendingProviderRefundId,...safe}=payment;return safe;
}
export function customerOrder<T extends {items: {name:string;quantity:number;unitCost:number;unitCostKnown:boolean;sellerSnapshotId:string|null;sellerCommissionBps:number}[];shipments:Prisma.OrderShipmentGetPayload<{select:typeof shipmentSelect}>[];checkoutKey:string;checkoutFingerprint:string;courierShipmentId:string|null;courierLabelUrl:string|null;payments:PrivatePayment[]}>(order:T) {
  const {checkoutKey,checkoutFingerprint,courierShipmentId,courierLabelUrl,items,payments,shipments,...rest}=order;
  return {...rest,shipments:shipments.map(({sellerId,...shipment})=>({...shipment,items:items.filter(item=>item.sellerSnapshotId===sellerId).map(({name,quantity})=>({name,quantity}))})),items:items.map(({unitCost,unitCostKnown,sellerSnapshotId,sellerCommissionBps,...item})=>item),payments:payments.map(customerPayment)};
}
export async function serial<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T> {
  for(let attempt=0;;attempt++){
    try { return await db.$transaction(fn,{isolationLevel:'Serializable',timeout:12000}); }
    catch(e){ if(!(e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2034')) throw e;
      if(attempt>=5) conflict('Concurrent update; please retry');
      await new Promise(resolve=>setTimeout(resolve,15*(attempt+1)));
    }
  }
}
export async function audit(tx:Prisma.TransactionClient, actorId:string, action:string, entityType:string, entityId:string, metadata?:Prisma.InputJsonValue){
  await tx.auditLog.create({data:{actorId,action,entityType,entityId,metadata}});
}
export const demoEnabled = () => false;

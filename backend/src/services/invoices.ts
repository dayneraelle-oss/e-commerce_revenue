import {z} from 'zod';
import {audit,conflict,missing,serial,text} from '../core';

const tin=z.string().trim().regex(/^\d{3}-\d{3}-\d{3}(?:-\d{3,5})?$/,'Enter the registered TIN, for example 123-456-789-000');
export const issuerBody=z.object({legalName:text,tin,registeredAddress:text}).strict();
export const invoiceBody=z.object({number:z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9 /._-]{0,63}$/).transform(s=>s.toUpperCase()),buyerName:text.optional(),buyerTin:tin.optional(),buyerAddress:text.optional()}).strict();

export async function issueInvoice(orderId:string,operator:string,input:z.infer<typeof invoiceBody>){
  return serial(async tx=>{
    const order=await tx.order.findUnique({where:{id:orderId},include:{payments:{include:{refunds:true}},items:true,salesInvoice:true}});
    if(!order)missing();
    if(order.salesInvoice){
      const saved=order.salesInvoice.snapshot as {request?:unknown};
      const prior=invoiceBody.safeParse(saved.request);
      if(order.salesInvoice.voidedAt===null&&prior.success&&JSON.stringify(prior.data)===JSON.stringify(input))return order.salesInvoice;
      conflict('This order already has an invoice record');
    }
    if(order.status!=='DELIVERED'||!order.payments.some(p=>p.method==='COD'&&p.paidAt)||order.payments.some(p=>p.refunds.some(r=>r.amount>0)))conflict('Issue an invoice for a delivered, collected COD order before recording monetary refunds');
    const issuer=await tx.invoiceIssuer.findUnique({where:{id:1}});
    if(!issuer)conflict('Save the registered business details before issuing invoices');
    const shipping=order.address as {recipient?:string;street?:string;city?:string;province?:string;postalCode?:string};
    const {number,...buyer}=input;
    const doc=await tx.salesInvoice.create({data:{orderId,number,issuedAt:new Date(),issuedBy:operator,snapshot:{
      request:input,issuer:{legalName:issuer.legalName,tin:issuer.tin,registeredAddress:issuer.registeredAddress},
      buyer:{name:buyer.buyerName??shipping.recipient??'',tin:buyer.buyerTin??null,address:buyer.buyerAddress??[shipping.street,shipping.city,shipping.province,shipping.postalCode].filter(Boolean).join(', ')},
      currency:order.currency,subtotal:order.subtotal,discount:order.discount,shipping:order.shipping,tax:order.tax,total:order.total,
      lines:order.items.map(i=>({name:i.name,sku:i.sku,quantity:i.quantity,unitPrice:i.unitPrice,discount:i.discount})),
    }}});
    await audit(tx,operator,'SALES_INVOICE_ISSUED','SalesInvoice',doc.id,{orderId,number});
    return doc;
  });
}

export async function voidInvoice(invoiceId:string,operator:string,reason:string){
  return serial(async tx=>{
    const doc=await tx.salesInvoice.findUnique({where:{id:invoiceId}});if(!doc)missing();
    if(doc.voidedAt){if(doc.voidReason===reason)return doc;conflict('This invoice is already void');}
    const result=await tx.salesInvoice.update({where:{id:invoiceId},data:{voidedAt:new Date(),voidReason:reason}});
    await audit(tx,operator,'SALES_INVOICE_VOIDED','SalesInvoice',invoiceId,{reason});return result;
  });
}

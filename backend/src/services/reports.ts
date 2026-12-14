import {z} from 'zod';
import {Prisma} from '@prisma/client';
import {db,method,Problem,status} from '../core';

export const dateKey=(date:Date)=>date.toISOString().slice(0,10);
const day=86_400_000, offset=8*3_600_000;
export const manilaDay=(date:Date)=>dateKey(new Date(date.getTime()+offset));
const localStart=(key:string)=>new Date(Date.parse(`${key}T00:00:00.000Z`)-offset);
const validDay=z.string().regex(/^20\d\d-\d\d-\d\d$/).refine(s=>{const n=Date.parse(`${s}T00:00:00Z`);return Number.isFinite(n)&&dateKey(new Date(n))===s;},'Invalid local calendar date');
export const filters=z.object({from:validDay.optional(),to:validDay.optional(),grouping:z.enum(['daily','weekly','monthly','yearly']).default('daily'),method:method.optional(),status:status.optional()}).transform(q=>{
  const today=manilaDay(new Date());const to=q.to??today;return {...q,to,from:q.from??manilaDay(new Date(localStart(to).getTime()-29*day))};
}).refine(q=>{const duration=localStart(q.to).getTime()-localStart(q.from).getTime();return duration>=0 && duration<366*day;},'Choose an inclusive range of at most 366 days');
type Filters=z.infer<typeof filters>;
export function windowFor(q:Filters){return {gte:localStart(q.from),lt:new Date(localStart(q.to).getTime()+day)};}
export function previousPeriod(q:Filters):Filters{
  const {gte,lt}=windowFor(q);
  return {...q,from:manilaDay(new Date(2*gte.getTime()-lt.getTime())),to:manilaDay(new Date(gte.getTime()-day))};
}
const bucket=(date:Date, grouping:Filters['grouping'])=>{
  const key=manilaDay(date);
  if(grouping==='daily') return key;
  if(grouping==='monthly') return `${key.slice(0,7)}-01`;
  if(grouping==='yearly') return `${key.slice(0,4)}-01-01`;
  const d=new Date(`${key}T00:00:00Z`);return dateKey(new Date(d.getTime()-((d.getUTCDay()+6)%7)*day));
};
const blank=()=>({orders:0,grossSales:0,discounts:0,refundedMerchandise:0,netMerchandiseRevenue:0,netRevenue:0,cogs:0,unknownCostUnits:0,grossProfit:0,shipping:0,netShippingRevenue:0,tax:0,netTax:0,cohortRefunds:0,captures:0,refunds:0,netCashCollections:0,expenses:0,courierFees:0,operatingProfitEstimate:0,operatingMarginBps:0,averageOrderValue:0});
const finish=(s:ReturnType<typeof blank>)=>{
  s.netMerchandiseRevenue=s.grossSales-s.discounts-s.refundedMerchandise;s.grossProfit=s.netMerchandiseRevenue-s.cogs;
  s.netCashCollections=s.captures-s.refunds;s.operatingProfitEstimate=s.grossProfit+s.netShippingRevenue-s.expenses-s.courierFees;
  s.netRevenue=s.netMerchandiseRevenue+s.netShippingRevenue;
  s.operatingMarginBps=s.netRevenue>0?Math.round(s.operatingProfitEstimate/s.netRevenue*10000):0;
  s.averageOrderValue=s.orders?Math.round((s.grossSales-s.discounts+s.shipping+s.tax)/s.orders):0;
  return s.unknownCostUnits?{...s,cogs:null,grossProfit:null,operatingProfitEstimate:null,operatingMarginBps:null}:s;
};
export async function reports(q:Filters){
  const range=windowFor(q);
  const paymentFilter={method:q.method,order:{status:q.status}};
  const orders=()=>db.order.groupBy({by:['status'],where:{createdAt:range,status:q.status,payments:q.method?{some:{method:q.method}}:undefined},_count:{_all:true}});
  const read=()=>db.$transaction([
    db.order.findMany({where:{status:q.status,payments:{some:{method:q.method,paidAt:range}}},include:{items:{include:{returns:{where:{refund:{refundedAt:{lt:range.lt}}}}}},payments:{where:{method:q.method,paidAt:{not:null}},include:{refunds:{where:{refundedAt:{lt:range.lt}}}},orderBy:{paidAt:'asc'}}}}),
    db.payment.findMany({where:{...paymentFilter,paidAt:range},select:{paidAt:true,amount:true,method:true}}),
    db.refund.findMany({where:{refundedAt:range,payment:{...paymentFilter,paidAt:{not:null}}},select:{refundedAt:true,amount:true,payment:{select:{method:true}}}}),
    db.expense.findMany({where:{incurredAt:range,voidedAt:null},select:{category:true,amount:true,incurredAt:true}}),
    orders(),
    db.product.count({where:{active:true,category:{active:true},stock:{lte:5}}}),
    db.codRemittance.findMany({where:{fee:{gt:0},reconciledAt:range,payment:{...paymentFilter,AND:[{method:'COD'}]}},select:{fee:true,reconciledAt:true}}),
  ],{isolationLevel:'RepeatableRead'});
  const transient=(e:unknown)=>e instanceof Prisma.PrismaClientKnownRequestError&&['P1001','P1002','P1017','P2024','P2028'].includes(e.code);
  const [cohort,captures,refunds,expenses,orderCounts,lowStock,courierFees]=await read().catch(async error=>{
    if(!transient(error))throw error;
    await new Promise(resolve=>setTimeout(resolve,150));
    return read().catch(next=>{if(!transient(next))throw next;console.warn('Report snapshot temporarily unavailable',{first:error.code,retry:next.code});throw new Problem(503,'REPORT_UNAVAILABLE','Reports are temporarily unavailable. Try again shortly.');});
  });
    const summary=blank(), trend=new Map<string,ReturnType<typeof blank>>();
    const period=(d:Date)=>{const key=bucket(d,q.grouping);let row=trend.get(key);if(!row){row=blank();trend.set(key,row);}return row;};
    const each=(d:Date, fn:(row:ReturnType<typeof blank>)=>void)=>{fn(summary);fn(period(d));};
    const products=new Map<string,{productId:string;name:string;sku:string;units:number;netMerchandiseRevenue:number;cogs:number;unknownCostUnits:number}>();
    const categories=new Map<string,{name:string;units:number;netMerchandiseRevenue:number;cogs:number;unknownCostUnits:number}>();
    for(const order of cohort){
      const paid=order.payments[0]?.paidAt;
      if(!paid || paid<range.gte || paid>=range.lt) continue;
      const related=order.payments.flatMap(p=>p.refunds);
      each(paid,s=>{s.orders++;s.shipping+=order.shipping;s.tax+=order.tax;s.netShippingRevenue+=order.shipping-related.reduce((a,r)=>a+r.shipping,0);s.netTax+=order.tax-related.reduce((a,r)=>a+r.tax,0);s.cohortRefunds+=related.reduce((a,r)=>a+r.amount,0);});
      for(const item of order.items){
        const returned=item.returns.reduce((a,r)=>a+r.resalableQuantity,0);
        const refunded=item.returns.reduce((a,r)=>a+r.amount,0);
        const gross=item.quantity*item.unitPrice,cost=(item.quantity-returned)*item.unitCost;
        const unknown=item.unitCostKnown?0:item.quantity-returned;
        each(paid,s=>{s.grossSales+=gross;s.discounts+=item.discount;s.refundedMerchandise+=refunded;s.cogs+=cost;s.unknownCostUnits+=unknown;});
        const product=products.get(item.productId)??{productId:item.productId,name:item.name,sku:item.sku,units:0,netMerchandiseRevenue:0,cogs:0,unknownCostUnits:0};products.set(item.productId,product);
        const category=categories.get(item.categoryName)??{name:item.categoryName,units:0,netMerchandiseRevenue:0,cogs:0,unknownCostUnits:0};categories.set(item.categoryName,category);
        for(const row of [product,category]){row.units+=item.quantity-returned;row.netMerchandiseRevenue+=gross-item.discount-refunded;row.cogs+=cost;row.unknownCostUnits+=unknown;}
      }
    }
    const payments=new Map<string,{method:string;captures:number;refunds:number}>();
    const paymentRow=(method:string)=>{const row=payments.get(method)??{method,captures:0,refunds:0};payments.set(method,row);return row;};
    for(const c of captures){each(c.paidAt!,s=>s.captures+=c.amount);paymentRow(c.method).captures+=c.amount;}
    for(const r of refunds){each(r.refundedAt,s=>s.refunds+=r.amount);paymentRow(r.payment.method).refunds+=r.amount;}
    const expenseGroups=new Map<string,number>();
    for(const e of expenses){each(e.incurredAt,s=>s.expenses+=e.amount);expenseGroups.set(e.category,(expenseGroups.get(e.category)??0)+e.amount);}
    for(const fee of courierFees)each(fee.reconciledAt,s=>s.courierFees+=fee.fee);
    return {summary:{...finish(summary),lowStock,placedOrders:orderCounts.reduce((a,o)=>a+o._count._all,0)},
      revenue:[...trend].sort(([a],[b])=>a.localeCompare(b)).map(([period,row])=>({period,...finish(row)})),
      products:[...products.values()].sort((a,b)=>b.units-a.units||a.sku.localeCompare(b.sku)).map(r=>({...r,cogs:r.unknownCostUnits?null:r.cogs})),
      categories:[...categories.values()].sort((a,b)=>b.netMerchandiseRevenue-a.netMerchandiseRevenue||a.name.localeCompare(b.name)).map(r=>({...r,cogs:r.unknownCostUnits?null:r.cogs})),
      payments:[...payments.values()].map(r=>({...r,netCashCollections:r.captures-r.refunds})),
      expenses:[...expenseGroups].map(([category,amount])=>({category,amount})),orders:orderCounts.map(o=>({status:o.status,orders:o._count._all}))};
}
export function csv(rows:Record<string,string|number|null>[],headers:string[]){
  const escape=(v:string|number|null|undefined)=>{const raw=String(v??'');const safe=typeof v==='string' && /^[\s\u0000-\u001f\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(raw)?`'${raw}`:raw;return `"${safe.replace(/"/g,'""')}"`;};
  return [headers.map(escape).join(','),...rows.map(row=>headers.map(h=>escape(row[h])).join(','))].join('\r\n')+'\r\n';
}

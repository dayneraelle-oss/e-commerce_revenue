import {Router} from 'express';
import {z} from 'zod';
import {csv,filters,previousPeriod,reports,windowFor} from '../services/reports';
import {db} from '../core';
export const reportRoutes=Router();
const names=['summary','revenue','products','categories','payments','expenses','orders'] as const;
reportRoutes.get('/inventory',async(req,res)=>{
  const format=z.enum(['json','csv']).default('json').parse(req.query.format);
  const rows=await db.product.findMany({select:{id:true,sku:true,name:true,stock:true,cost:true,costKnown:true,active:true,category:{select:{name:true,active:true}}},orderBy:[{sku:'asc'},{id:'asc'}]});
  const data=rows.map(({category,active,costKnown,...row})=>({...row,cost:costKnown?row.cost:null,category:category.name,visibility:active&&category.active?'Active':'Archived',inventoryCost:costKnown?String(BigInt(row.stock)*BigInt(row.cost)):null}));
  if(format==='csv'){res.attachment('erd-inventory.csv').type('text/csv').send(csv(data,['sku','name','category','visibility','stock','cost','inventoryCost']));return;}
  res.json({data});
});
reportRoutes.get('/comparison',async(req,res)=>{
  const q=filters.parse(req.query),previous=previousPeriod(q);
  const [now,before]=await Promise.all([reports(q),reports(previous)]);
  const base=before.summary.netRevenue;
  res.json({data:{current:now.summary,previous:before.summary,previousFrom:previous.from,previousTo:previous.to,revenueGrowthBps:base>0?Math.round((now.summary.netRevenue-base)/base*10000):null}});
});
reportRoutes.get('/overview',async(req,res)=>{
  const q=filters.parse(req.query);
  res.json({data:await reports(q)});
});
reportRoutes.get('/dashboard',async(req,res)=>{
  const q=filters.parse(req.query),prior=previousPeriod(q),range=windowFor(q);
  const customerCount=async(d:ReturnType<typeof windowFor>)=>{
    const [r]=await db.$queryRaw<{count:bigint}[]>`SELECT COUNT(DISTINCT "customerId")::bigint AS count FROM "Order" WHERE "createdAt">=${d.gte} AND "createdAt"<${d.lt}`;
    return Number(r.count);
  };
  const [current,previous,customers,previousCustomers,recent]=await Promise.all([reports(q),reports(prior),customerCount(range),customerCount(windowFor(prior)),db.order.findMany({where:{createdAt:range},take:5,orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,total:true,createdAt:true,status:true,deliveryIssue:true,customer:{select:{name:true}}}})]);
  const top=current.products.slice(0,5);
  const products=await db.product.findMany({where:{id:{in:top.map(p=>p.productId)}},select:{id:true,imageUrl:true,photo:{select:{id:true,updatedAt:true}}}});
  res.json({data:{current,previous,customers,previousCustomers,recent,top:top.map(row=>({...row,product:products.find(p=>p.id===row.productId)}))}});
});
reportRoutes.get('/export',async(req,res)=>{
  const q=filters.parse(req.query);const type=z.enum(names).default('summary').parse(req.query.report);
  const result=await reports(q);const rows=type==='summary'?[result.summary]:result[type];
  const headers:{[K in typeof names[number]]:string[]}={summary:Object.keys(result.summary),revenue:['period',...Object.keys(result.summary).filter(k=>k!=='lowStock' && k!=='placedOrders')],products:['name','sku','units','netMerchandiseRevenue','cogs','unknownCostUnits'],categories:['name','units','netMerchandiseRevenue','cogs','unknownCostUnits'],payments:['method','captures','refunds','netCashCollections'],expenses:['category','amount'],orders:['status','orders']};
  res.attachment(`erd-${type}-${q.from}-${q.to}.csv`).type('text/csv').send(csv(rows,headers[type]));
});
for(const name of names) reportRoutes.get(`/${name}`,async(req,res)=>{
  const q=filters.parse(req.query);res.json({data:(await reports(q))[name],meta:{...q,currency:'PHP',timezone:'Asia/Manila'}});
});

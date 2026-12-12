import {useState} from 'react';
import {useQuery,useMutation} from '@tanstack/react-query';
import {Bar,BarChart,CartesianGrid,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis,Legend} from 'recharts';
import {download,get,peso,queryString} from '../api/erd';
import {Empty,ErrorMessage,Loading,statuses} from '../components/erd-ui';
import {LowStock,Table} from './admin';
import {Transactions} from './business';
import './financial.css';
const metrics={orders:'Paid orders',placedOrders:'Orders placed',grossSales:'Gross merchandise sales',discounts:'Discounts',refundedMerchandise:'Merchandise refunds',netMerchandiseRevenue:'Net merchandise revenue',netRevenue:'Net revenue',cogs:'Cost of goods sold',grossProfit:'Gross profit',shipping:'Gross shipping',netShippingRevenue:'Net shipping revenue',tax:'Gross tax (excluded from revenue)',netTax:'Net tax',cohortRefunds:'Paid-cohort refunds',captures:'Cash captured',refunds:'Cash refunds',netCashCollections:'Net cash collections',expenses:'Recorded operating expenses',courierFees:'Withheld COD courier fees',operatingProfitEstimate:'Operating profit estimate',operatingMarginBps:'Operating profit margin',averageOrderValue:'Average order value',lowStock:'Low-stock products'};
type Metric=keyof typeof metrics;
type NullableMetric='cogs'|'grossProfit'|'operatingProfitEstimate'|'operatingMarginBps';
type Summary=Record<Exclude<Metric,NullableMetric>,number>&Record<NullableMetric,number|null>&{unknownCostUnits:number};
type ReportRow=Record<string,string|number|null>;
const reportNames={summary:'Summary',revenue:'Revenue trend',products:'Best-selling products',categories:'Category performance',payments:'Payment breakdown',expenses:'Expense summary',orders:'Order status breakdown'};
type Report=keyof typeof reportNames;
const columns:Record<Exclude<Report,'summary'|'revenue'>,string[]>={products:['sku','name','units','netMerchandiseRevenue','cogs'],categories:['name','units','netMerchandiseRevenue','cogs'],payments:['method','captures','refunds','netCashCollections'],expenses:['category','amount'],orders:['status','orders']};
const day=(days=0)=>new Date(Date.now()+28_800_000+days*86_400_000).toISOString().slice(0,10);
const monthStart=()=>`${day().slice(0,7)}-01`;
const counts=new Set(['units','lowStock','orders','placedOrders']);
const pct=(bps:number)=>`${(bps/100).toFixed(2)}%`;
const value=(key:Metric,row:Summary)=>{const amount=row[key];return amount===null?'Unavailable':key==='operatingMarginBps'?row.netRevenue>0?pct(amount):'—':counts.has(key)?amount:peso(amount);};
function CostNotice({summary}:{summary?:Summary}){return summary&&summary.unknownCostUnits>0?<p role="status">Profit and cost totals are unavailable: {summary.unknownCostUnits} sold unit(s) have no verified order cost.</p>:null;}
export function Reports({dashboard=false}:{dashboard?:boolean}){
  const [from,setFrom]=useState(()=>dashboard?monthStart():day(-29)),[to,setTo]=useState(()=>day()),[grouping,setGrouping]=useState('daily'),[method,setMethod]=useState(''),[status,setStatus]=useState('');
  const [detail,setDetail]=useState<Exclude<Report,'summary'|'revenue'>>('products'),[exportType,setExport]=useState<Report>('summary');
  const params=queryString({from,to,grouping,method,status});const enabled=!!from&&!!to&&from<=to;
  const overview=useQuery({queryKey:['reports','overview',params],enabled,queryFn:()=>get<{summary:Summary;revenue:ReportRow[]}&Record<keyof typeof columns,ReportRow[]>>(`/admin/reports/overview${params}`)});
  const summary={...overview,data:overview.data?.summary},trend={...overview,data:overview.data?.revenue},categories={...overview,data:overview.data?.categories};
  const comparison=useQuery({queryKey:['reports','comparison',params],enabled:enabled&&dashboard,queryFn:()=>get<{previous:Summary;previousFrom:string;previousTo:string;revenueGrowthBps:number|null}>(`/admin/reports/comparison${params}`)});
  const rows={...overview,data:overview.data?.[detail]};
  const save=useMutation({mutationFn:()=>download('/admin/reports/export'+queryString({from,to,grouping,method,status,report:exportType}),`erd-${exportType}-${from}-${to}.csv`)});
  const saveInventory=useMutation({mutationFn:()=>download('/admin/reports/inventory?format=csv','erd-inventory.csv')});
  const selected:Metric[]=dashboard?['grossSales','netRevenue','expenses','operatingProfitEstimate','placedOrders','operatingMarginBps']:Object.keys(metrics) as Metric[];
  return <>
    <h1>{dashboard?'Revenue dashboard':'Financial reports'}</h1>
    <p className="muted">PHP · Asia/Manila · Cash is shown on payment and refund event dates. Sales and profit use orders first paid in the range and apply refunds through the range end.</p>
    <div className="actions"><button type="button" onClick={()=>{setFrom(monthStart());setTo(day());}}>This month</button>{[[0,'Today'],[6,'Last 7 days'],[29,'Last 30 days']].map(([n,label])=><button key={label} onClick={()=>{setFrom(day(-Number(n)));setTo(day());}}>{label}</button>)}</div>
    <div className="filters">
      <label>From (inclusive)<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label>
      <label>To (inclusive)<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label>
      <label>Group by<select value={grouping} onChange={e=>setGrouping(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
      <label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}><option value="">All methods</option><option value="COD">Cash on delivery</option><option value="DEMO_ONLINE">Simulated online</option><option value="CARD_ONLINE">Card payment (Stripe)</option></select></label>
      <label>Order status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></label>
    </div>
    {!enabled&&<Empty>Choose a valid start and end date.</Empty>}
    <ErrorMessage error={summary.error} retry={()=>void summary.refetch()}/>{enabled&&summary.isPending&&<Loading/>}
    <CostNotice summary={summary.data}/>
    {overview.data&&<div className="grid kpis">{selected.map(k=><article className="card" key={k}><span>{metrics[k]}</span><strong>{value(k,overview.data.summary)}</strong></article>)}</div>}
    {dashboard&&<><ErrorMessage error={comparison.error}/>{comparison.data&&<p className="muted">Previous period ({comparison.data.previousFrom} to {comparison.data.previousTo}): {peso(comparison.data.previous.netRevenue)} net revenue · {comparison.data.revenueGrowthBps===null?'Growth unavailable without a positive baseline':`${pct(comparison.data.revenueGrowthBps)} revenue change`}</p>}</>}
    <section className="card report-chart"><h2>Revenue trend</h2>
      <ErrorMessage error={trend.error} retry={()=>void trend.refetch()}/>{enabled&&trend.isPending&&<Loading/>}{trend.data?.length===0&&<Empty>No financial events in the selected period.</Empty>}
      {!!trend.data?.length&&<div aria-label="Revenue trend chart" role="img"><ResponsiveContainer width="100%" height={300}><LineChart data={trend.data} margin={{left:12,right:18}}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="period" minTickGap={25}/><YAxis width={85} tickFormatter={v=>peso(Number(v))}/><Tooltip formatter={v=>peso(Number(v))}/><Legend/><Line name="Net revenue" dataKey="netRevenue" stroke="#1555ae" strokeWidth={2}/><Line name="Operating profit estimate" dataKey="operatingProfitEstimate" stroke="#08715d" strokeWidth={2}/></LineChart></ResponsiveContainer></div>}
    </section>
    {dashboard&&<><section className="card report-chart"><h2>Revenue by category</h2><ErrorMessage error={categories.error}/>{enabled&&categories.isPending&&<Loading/>}{categories.data?.length===0&&<Empty>No paid merchandise sales in this period.</Empty>}{!!categories.data?.length&&<div role="img" aria-label="Revenue by category chart"><ResponsiveContainer width="100%" height={280}><BarChart data={categories.data.slice(0,10)}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/><YAxis width={85} tickFormatter={peso}/><Tooltip formatter={v=>peso(Number(v))}/><Bar name="Net merchandise revenue" dataKey="netMerchandiseRevenue" fill="#1555ae"/></BarChart></ResponsiveContainer></div>}</section><Transactions recent/><LowStock/></>}
    {!dashboard&&<section><h2>Report breakdown</h2><div className="filters">
      <label>View<select value={detail} onChange={e=>setDetail(e.target.value as typeof detail)}>{Object.keys(columns).map(k=><option value={k} key={k}>{reportNames[k as Report]}</option>)}</select></label>
      <label>CSV report<select value={exportType} onChange={e=>setExport(e.target.value as Report)}>{Object.entries(reportNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
      <button disabled={!enabled||save.isPending} onClick={()=>save.mutate()}>Download CSV</button><button type="button" disabled={saveInventory.isPending} onClick={()=>saveInventory.mutate()}>Download inventory snapshot</button>
    </div><ErrorMessage error={save.error??saveInventory.error}/><ErrorMessage error={rows.error} retry={()=>void rows.refetch()}/>{enabled&&rows.isPending&&<Loading/>}
    {rows.data&&<Table<ReportRow> items={rows.data} rowKey={(_,i)=>String(i)} columns={columns[detail].map(key=>({title:metrics[key as Metric]??key[0].toUpperCase()+key.slice(1),render:r=>typeof r[key]==='number'&&!counts.has(key)?peso(Number(r[key])):r[key]}))}/>}</section>}
    <p className="muted">Operating profit includes withheld COD courier fees on their remittance date. Other expenses and stock are not filtered by order status or payment method.</p>
  </>;
}

const profitLines:Metric[]=['grossSales','discounts','refundedMerchandise','netMerchandiseRevenue','netShippingRevenue','netRevenue','cogs','grossProfit','expenses','courierFees','operatingProfitEstimate','operatingMarginBps'];
const planFields=[['sales','Gross sales'],['discounts','Discounts'],['refunds','Returns and refunds'],['cost','Cost of goods sold'],['expenses','Operating expenses'],['other','Other expenses and taxes']] as const;
function ProfitCalculator(){
  const [amounts,setAmounts]=useState<Record<string,string>>({});
  const cents=(key:string)=>Math.round((Number(amounts[key])||0)*100);
  const net=cents('sales')-cents('discounts')-cents('refunds'),gross=net-cents('cost'),profit=gross-cents('expenses')-cents('other');
  return <section className="card no-print"><h2>Profit calculator</h2><p className="muted">For planning only. Entries here do not affect your accounts or reports.</p><div className="filters">{planFields.map(([key,label])=><label key={key}>{label} (₱)<input type="number" min="0" max="1000000000" step="0.01" value={amounts[key]??''} onChange={e=>{const amount=e.target.value;if(!amount||(Number(amount)>=0&&Number(amount)<=1_000_000_000))setAmounts(old=>({...old,[key]:amount}));}}/></label>)}</div><p>Net revenue {peso(net)} · Gross profit {peso(gross)} · Net profit {peso(profit)} · Margin {net>0?pct(Math.round(profit/net*10000)):'—'}</p><button type="button" onClick={()=>setAmounts({})}>Reset calculator</button></section>;
}
export function ProfitLoss(){
  const [from,setFrom]=useState(monthStart),[to,setTo]=useState(()=>day());
  const params=queryString({from,to});const enabled=!!from&&!!to&&from<=to;
  const q=useQuery({queryKey:['reports','summary',params],enabled,queryFn:()=>get<Summary>('/admin/reports/summary'+params)});
  const save=useMutation({mutationFn:()=>download('/admin/reports/export'+queryString({from,to,report:'summary'}),`erd-summary-${from}-${to}.csv`)});
  return <section className="profit-report"><h1>Profit and loss</h1><p>Philippine peso · Asia/Manila · {from} to {to}</p><div className="filters no-print"><label>From<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label><button type="button" disabled={!q.data||save.isPending} onClick={()=>save.mutate()}>Download CSV</button><button type="button" disabled={!q.data} onClick={()=>window.print()}>Print / save PDF</button></div>
    {!enabled&&<Empty>Choose a valid start and end date.</Empty>}<ErrorMessage error={q.error}/><ErrorMessage error={save.error}/>{enabled&&q.isPending&&<Loading/>}{q.data&&<><Table items={profitLines.map(key=>({key,amount:value(key,q.data)}))} rowKey={r=>r.key} columns={[{title:'Line item',render:r=>metrics[r.key]},{title:'Amount',render:r=>r.amount}]}/><p className="muted">Tax collected is excluded from revenue. The operating profit estimate subtracts recorded expenses; it is not an audited net profit figure.</p></>}
    <CostNotice summary={q.data}/><ProfitCalculator/>
  </section>;
}

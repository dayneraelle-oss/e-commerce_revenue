import {useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {api,get,localDate,peso,queryString,send} from '../api/erd';
import {Dialog,Empty,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {Resource,Table} from './admin';
import {useAction,useSession} from '../hooks/erd';
import type {Address,OrderPackage,Status} from '../api/erd';
import {packageLabels,PackageFulfillment} from '../components/package-fulfillment';
import {amount,count,DateRange,day,Metric,monthStart,Panel,StatusMark} from '../components/dashboard-parts';
import {Icon,type ShopIcon} from '../components/commerce-icons';

export function SellerHome(){
  const user=useSession().data?.user,[from,setFrom]=useState(monthStart),[to,setTo]=useState(day);
  type Totals={orders:number;revenue:number;products:number;customers:number};
  const metrics=useQuery({queryKey:['seller-dashboard',from,to],enabled:!!from&&!!to&&from<=to,queryFn:()=>get<{current:Totals;previous:Totals}>('/seller/dashboard'+queryString({from,to}))});
  const m=metrics.data?.current,p=metrics.data?.previous;
  const shortcuts:{to:string;label:string;icon:ShopIcon}[]=[{to:'/seller/products?edit=new',label:'Add New Product',icon:'box'},{to:'/seller/orders',label:'View Orders',icon:'orders'},{to:'/seller/sales',label:'View Sales Report',icon:'chart'},{to:'/seller/settlement',label:'Review Settlement',icon:'coins'}];
  return <div className="se-seller-grid"><div className="se-column"><div className="se-page-head"><div><h1 aria-label={`Seller dashboard: Welcome, ${user?.name??'Seller'}`}>Welcome, {user?.name??'Seller'}!</h1><p>Manage your products and store performance.</p></div><DateRange {...{from,to,setFrom,setTo}}/></div><ErrorMessage error={metrics.error} retry={()=>void metrics.refetch()}/><div className="se-kpis"><Metric label="Total Orders" icon="cart" value={count(m?.orders)} current={m?.orders} previous={p?.orders}/><Metric label="Net Merchandise" icon="coins" value={amount(m?.revenue)} current={m?.revenue} previous={p?.revenue}/><Metric label="Total Products" icon="box" value={count(m?.products)} current={m?.products} previous={p?.products}/><Metric label="Total Customers" icon="users" value={count(m?.customers)} current={m?.customers} previous={p?.customers}/></div><Resource kind="products" embedded/></div>
    <div className="se-column"><section className="se-panel se-profile-card"><div className="se-profile-cover"><Icon name="shop" size={44}/></div><h2>{user?.name??'Your store'}</h2><p className="muted">ShopEase Seller Center</p><span className="se-status delivered">Active</span><p/><Link to="/profile" className="button">Edit account profile</Link></section><Panel title="Quick Actions" className="se-quick">{shortcuts.map(s=><Link key={s.to} to={s.to}><Icon name={s.icon} size={17}/>{s.label}<Icon name="chevron" size={14}/></Link>)}</Panel></div></div>;
}
export function SellerShipping(){
  const path='/seller/shipping-settings';
  const settings=useQuery({queryKey:['seller-shipping'],queryFn:()=>get<{shippingFee:number|null}>(path)});
  const save=useAction((shippingFee:number|null)=>send(path,'PUT',{shippingFee}));
  return <section className="card narrow"><h1>Shipping settings</h1>
    <p>Your fee is charged once per order that includes your products. When an order includes other sellers, their shipping fees may also apply.</p>
    <ErrorMessage error={settings.error} retry={()=>void settings.refetch()}/>{settings.isPending&&<Loading/>}
    {settings.data&&<form key={settings.data.shippingFee??'default'} onSubmit={e=>{
      e.preventDefault();const fee=String(new FormData(e.currentTarget).get('shipping')??'');
      save.mutate(fee===''?null:Math.round(Number(fee)*100));
    }}><label>Flat shipping fee (₱)<input name="shipping" type="number" min="0" max="100000" step="0.01" defaultValue={settings.data.shippingFee===null?'':(settings.data.shippingFee/100).toFixed(2)} onChange={()=>{if(!save.isPending)save.reset();}} disabled={save.isPending}/></label>
    <small>Leave blank to use the platform rate. Enter 0 to offer free shipping on your products.</small>
    <ErrorMessage error={save.error}/>{save.isSuccess&&<p role="status">Shipping settings saved.</p>}
    <button type="submit" className="primary" disabled={save.isPending}>Save shipping fee</button></form>}
  </section>;
}
type Sale={id:string;name:string;sku:string;quantity:number;createdAt:string;netMerchandise:number;returnedUnits:number};
export function SellerOrders(){
  const [page,setPage]=useState(1),[search,setSearch]=useState(''),[selected,setSelected]=useState<string|null>(null);
  const [params,setParams]=useSearchParams(),order=params.get('order')??undefined;
  type Row={id:string;status:Status;deliveryIssue:string|null;createdAt:string;merchandise:number;items:{name:string;quantity:number}[];shipment:OrderPackage|null;shippingAddress:Address|null};
  const path='/seller/orders'+queryString({page,search:search.trim(),order});const orders=useQuery({queryKey:['seller-orders',path],queryFn:()=>api<Row[]>(path)});
  const current=orders.data?.data.find(o=>o.id===selected);
  const packageAction=(o:Row)=>{
    if(o.status==='PENDING'||o.status==='CONFIRMED')return <span className="muted">Waiting for ShopEase to start processing</span>;
    if(o.shipment)return <button onClick={()=>setSelected(o.id)}>View my package</button>;
    return <span className="muted">{o.status==='PROCESSING'?'No seller package assigned. Contact ShopEase.':o.status==='CANCELLED'?'No package':'Managed by ShopEase'}</span>;
  };
  return <><h1>Orders for my products</h1><p className="muted">You can pack your items once ShopEase moves the order to Processing. Enter tracking after handing your package to the courier.</p>{order&&<button type="button" onClick={()=>{setParams({});setSearch('');setPage(1);}}>Show all orders</button>}<label>Find by product<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><ErrorMessage error={orders.error}/>{orders.isPending&&<Loading/>}{orders.data&&<Table items={orders.data.data} rowKey={o=>o.id} columns={[{title:'Order',render:o=>`#${o.id.slice(0,8)}`},{title:'Products',render:o=>o.items.map(i=>`${i.quantity} × ${i.name}`).join(', ')},{title:'Status',render:o=>o.shipment&&!['PENDING','CONFIRMED','CANCELLED'].includes(o.status)?packageLabels[o.shipment.status]:<StatusMark status={o.deliveryIssue==='RETURNED'?'RETURNED':o.status}/>},{title:'Merchandise',render:o=>peso(o.merchandise)},{title:'Date',render:o=>localDate(o.createdAt)},{title:'Package',render:packageAction}]}/>}<Pagination page={page} setPage={setPage} meta={orders.data?.meta}/>
    {current?.shipment&&<Dialog title={`Package for order #${current.id.slice(0,8)}`} close={()=>setSelected(null)}><PackageFulfillment parcel={{...current.shipment,items:current.items}} orderId={current.id} orderStatus={current.status} scope="seller" address={current.shippingAddress}/></Dialog>}
  </>;
}
export function SellerSales(){
  const [page,setPage]=useState(1),[search,setSearch]=useState('');
  const path='/seller/sales'+queryString({page,search:search.trim()});
  const result=useQuery({queryKey:['seller-sales',path],queryFn:()=>api<Sale[]>(path)});
  return <><h1>My product sales</h1><p className="muted">Paid order lines for your products. Net merchandise excludes discounts and merchandise refunds.</p><div className="filters"><label>Search item<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label></div><ErrorMessage error={result.error} retry={()=>void result.refetch()}/>{result.isPending&&<Loading/>}{result.data?.data.length===0&&<Empty>No paid product sales match your search.</Empty>}{!!result.data?.data.length&&<Table<Sale> items={result.data.data} rowKey={r=>r.id} columns={[{title:'Item',render:r=>r.name},{title:'SKU',render:r=>r.sku},{title:'Order date',render:r=>localDate(r.createdAt)},{title:'Units sold',render:r=>r.quantity},{title:'Resalable returns',render:r=>r.returnedUnits},{title:'Net merchandise',render:r=>peso(r.netMerchandise)}]}/>}<Pagination meta={result.data?.meta} page={page} setPage={setPage}/></>;
}

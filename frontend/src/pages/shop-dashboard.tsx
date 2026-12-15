import {useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {api,get,localDate,peso,queryString,send,type Category,type Order,type Product,type User} from '../api/erd';
import {useAction,useSession} from '../hooks/erd';
import {ErrorMessage,Loading} from '../components/erd-ui';
import {Icon} from '../components/commerce-icons';
import {SoldBy} from '../components/sold-by';
import {amount,count,DateRange,day,Metric,monthStart,Panel,ProductPhoto,RevenueChart,StatusMark} from '../components/dashboard-parts';

type Row={name:string;units:number;productId:string;netMerchandiseRevenue:number;product?:Product};
type Recent=Pick<Order,'id'|'total'|'createdAt'|'status'|'deliveryIssue'>&{customer:{name:string}};
type Snapshot={summary:{placedOrders:number;netRevenue:number};revenue:{period:string;netRevenue:number}[];products:Row[];orders:{status:string;orders:number}[]};
export function AdminDashboard(){
  const name=useSession().data?.user.name??'Admin',[from,setFrom]=useState(monthStart),[to,setTo]=useState(day);
  const query=useQuery({queryKey:['dashboard',from,to],enabled:!!from&&!!to&&from<=to,queryFn:()=>get<{current:Snapshot;previous:Snapshot;customers:number;previousCustomers:number;recent:Recent[];top:Row[]}>(`/admin/reports/dashboard${queryString({from,to})}`)});
  const signedIn=useQuery({queryKey:['dashboard-signed-in'],queryFn:()=>api<User[]>('/admin/users?signedIn=true&limit=5'),refetchInterval:30_000});
  const d=query.data,c=d?.current,p=d?.previous,units=(s?:Snapshot)=>s?.products.reduce((n,r)=>n+r.units,0);
  const parts=[{label:'Delivered',n:0,color:'#7828cc'},{label:'In progress',n:0,color:'#ba94ee'},{label:'Cancelled',n:0,color:'#eb86c2'}];
  c?.orders.forEach(r=>{parts[r.status==='DELIVERED'?0:r.status==='CANCELLED'?2:1].n+=r.orders;});
  const total=parts.reduce((n,r)=>n+r.n,0);let position=0;
  const wheel=total?'conic-gradient('+parts.map(r=>{const start=position;position+=r.n/total*100;return `${r.color} ${start}% ${position}%`;}).join(',')+')':'#eadcf8';
  return <><div className="se-page-head"><div><h1 aria-label={`Revenue dashboard: Welcome, ${name}`}>Welcome, {name}!</h1><p>Here’s an overview of your store performance.</p></div><DateRange {...{from,to,setFrom,setTo}}/></div><ErrorMessage error={query.error} retry={()=>void query.refetch()}/>
    <div className="se-kpis"><Metric label="Total Orders" icon="cart" value={count(c?.summary.placedOrders)} current={c?.summary.placedOrders} previous={p?.summary.placedOrders}/><Metric label="Total Revenue" icon="coins" value={amount(c?.summary.netRevenue)} current={c?.summary.netRevenue} previous={p?.summary.netRevenue}/><Metric label="Products Sold" icon="box" value={count(units(c))} current={units(c)} previous={units(p)}/><Metric label="Total Customers" icon="users" value={count(d?.customers)} current={d?.customers} previous={d?.previousCustomers}/></div>
    <Panel title="Signed-in users" icon="users" link={['/admin/users','View user directory']}>
      <ErrorMessage error={signedIn.error} retry={()=>void signedIn.refetch()}/>{signedIn.isPending&&<Loading/>}
      {signedIn.data&&<><p>{signedIn.data.meta?.total??signedIn.data.data.length} accounts have a valid session.</p>{signedIn.data.data.length>0&&<ul>{signedIn.data.data.map(user=><li key={user.id}>{user.name} ({user.role.replaceAll('_',' ')})</li>)}</ul>}</>}
    </Panel>
    <div className="se-admin-grid"><Panel title="Revenue Overview" icon="chart" link={['/admin/reports','View report']}>{query.isFetching&&!d?<Loading/>:<RevenueChart rows={c?.revenue.map(r=>({period:r.period,value:r.netRevenue}))??[]}/>}</Panel>
      <Panel title="Top Selling Products" icon="trophy" link={['/admin/reports','View all']}><div className="se-product-list">{d?.top.length?d.top.map(r=><div className="se-product-row" key={r.productId}><ProductPhoto product={r.product} name={r.name}/><div><strong>{r.name}</strong><small>Sold: {r.units}</small></div><strong>{peso(r.netMerchandiseRevenue)}</strong></div>):<p className="muted">No paid products in this period.</p>}</div></Panel>
      <Panel title="Order Summary" icon="orders"><div className="se-order-summary"><div className="se-donut" style={{background:wheel}}><div><strong>{total}</strong><small>Orders</small></div></div><ul className="se-legend">{parts.map(r=><li key={r.label}><span style={{background:r.color}}/>{r.label}<b>{total?Math.round(r.n/total*100):0}%</b></li>)}</ul></div></Panel>
      <Panel title="Recent Orders" icon="cart" link={['/admin/orders','View all']}><div className="shop-panel-table"><table className="se-table"><thead><tr><th>Order ID</th><th>Customer</th><th>Total</th><th>Status</th><th>Date</th></tr></thead><tbody>{d?.recent.map(o=><tr key={o.id}><td><Link to={`/admin/orders?search=${o.id}`}>#{o.id.slice(0,8)}</Link></td><td>{o.customer.name}</td><td>{peso(o.total)}</td><td><StatusMark status={o.deliveryIssue==='RETURNED'?'RETURNED':o.status}/></td><td>{localDate(o.createdAt)}</td></tr>)}</tbody></table>{!d?.recent.length&&<p className="muted">No orders in this period.</p>}</div></Panel></div></>;
}

function useSaved(){
  const userId=useSession().data!.user.id;
  const list=useQuery({queryKey:['saved-products',userId],queryFn:()=>get<Product[]>('/saved-products')});
  const change=useAction(({id,saved}:{id:string;saved:boolean})=>send(`/saved-products/${id}`,saved?'DELETE':'PUT'));
  return {items:list.data??[],toggle:(p:Product)=>change.mutate({id:p.id,saved:!!list.data?.some(item=>item.id===p.id)}),pending:list.isPending,disabled:!list.data||change.isPending,error:list.error??change.error};
}
function StoreTile({product:p,saved,toggle,saveDisabled}:{product:Product;saved:boolean;toggle:()=>void;saveDisabled:boolean}){
  const add=useAction(()=>send('/cart/items','POST',{productId:p.id,quantity:1}));
  return <article className="se-store-product"><Link to={`/products/${p.id}`} aria-label={`View ${p.name}`}><ProductPhoto product={p} name={p.name}/></Link><button type="button" className="se-icon-button se-save" aria-label={`Save ${p.name}`} aria-pressed={saved} disabled={saveDisabled} onClick={toggle}><Icon name="heart" size={15}/></button><Link to={`/products/${p.id}`}>{p.name}</Link><SoldBy seller={p.seller}/><strong>{peso(p.price)}</strong><button type="button" className="primary" disabled={!p.stock||add.isPending} onClick={()=>add.mutate()}>{!p.stock?'Out of stock':add.isSuccess?'Add another':'Add to cart'}</button><ErrorMessage error={add.error}/></article>;
}
export function SavedProducts(){const saved=useSaved();return <Panel title="Saved products" icon="heart" link={['/products','Browse products']}><ErrorMessage error={saved.error}/>{saved.pending?<Loading/>:saved.items.length?<div className="se-card-grid">{saved.items.map(p=><StoreTile key={p.id} product={p} saved saveDisabled={saved.disabled} toggle={()=>saved.toggle(p)}/>)}</div>:!saved.error&&<p className="muted">Save products with the heart button on your dashboard.</p>}</Panel>;}
export function CustomerDashboard(){
  const categories=useQuery({queryKey:['categories'],queryFn:()=>get<Category[]>('/categories')});
  const featured=useQuery({queryKey:['highlights'],queryFn:()=>get<Product[]>('/highlights')});
  const recentProducts=useQuery({queryKey:['latest-products'],queryFn:()=>get<Product[]>('/products?limit=12')});
  const saved=useSaved();
  const top=featured.data?.slice(0,4)??[],fallback=recentProducts.data?.slice(0,4)??[],shown=top.length?top:fallback;
  return <div className="se-column"><section className="se-hero"><img src="/shopease-hero.svg" alt=""/><h1>Shop Smarter with ShopEase</h1><p>Find everyday favorites and pay cash when your order arrives.</p><div className="se-order-actions"><Link to="/products"><Icon name="cart" size={17}/> Shop now</Link><Link to="/discover">Discover <Icon name="arrow" size={17}/></Link></div></section>
    <Panel title="Shop by Category" link={['/products','View all']}><div className="se-categories"><Link to="/products"><span className="se-tile-icon"><Icon name="grid"/></span>All products</Link>{categories.data?.slice(0,7).map(c=><Link key={c.id} to={`/products?categoryId=${c.id}`}><span className="se-tile-icon"><Icon name="tag"/></span>{c.name}</Link>)}</div><ErrorMessage error={categories.error}/></Panel>
    <Panel title={top.length?'Best Sellers':'Explore the Store'} link={['/products','View all']}><div className="se-card-grid">{shown.map(p=><StoreTile key={p.id} product={p} saved={saved.items.some(s=>s.id===p.id)} saveDisabled={saved.disabled} toggle={()=>saved.toggle(p)}/>)}</div><ErrorMessage error={featured.error??recentProducts.error??saved.error}/>{!shown.length&&<p className="muted">No products to show yet.</p>}</Panel></div>;
}

export function TrackOrder(){
  const navigate=useNavigate(),[tracking,setTracking]=useState(''),[error,setError]=useState('');
  const orders=useQuery({queryKey:['orders','tracking'],queryFn:()=>get<Order[]>('/orders?limit=20')});
  return <><h1>Track Your Order</h1><Panel title="Look up an order" icon="pin" link={['/orders','Order history']}><p>Open an order to see its delivery progress and the last reported location of each package, when available.</p><form className="se-track-form" onSubmit={e=>{
    e.preventDefault();const id=tracking.trim().replace(/^#/,'').toLowerCase();
    const match=orders.data?.filter(o=>o.id.startsWith(id));
    if(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))navigate(`/orders/${id}`);
    else if(/^[0-9a-f]{8}$/.test(id)&&match?.length===1)navigate(`/orders/${match[0].id}`);
    else setError('Enter the full order ID or choose an order from your history.');
  }}><label>Order ID<input value={tracking} onChange={e=>{setTracking(e.target.value);setError('');}} required/></label><button className="primary">Track</button></form>{error&&<p role="alert">{error}</p>}</Panel><Panel title="Recent orders" icon="box"><ErrorMessage error={orders.error} retry={()=>void orders.refetch()}/>{orders.isPending&&<Loading/>}{orders.data?.map(o=><Link className="se-order-item" key={o.id} to={`/orders/${o.id}`}><strong>#{o.id.slice(0,8)}</strong><StatusMark status={o.deliveryIssue==='RETURNED'?'RETURNED':o.status}/><small>{localDate(o.createdAt)}</small></Link>)}{orders.data?.length===0&&<p>No orders yet.</p>}</Panel></>;
}

export function CustomerSpending(){
  const spending=useQuery({queryKey:['orders','spending'],queryFn:()=>get<{total:number;previous:number;series:{period:string;value:number}[]}>('/orders/spending')});
  return <><h1>Spending Analytics</h1><Panel title="Spending Overview" icon="chart" className="se-spend"><ErrorMessage error={spending.error} retry={()=>void spending.refetch()}/>{spending.isPending&&<Loading/>}{spending.data&&<><small>This month · your COD payments less refunds</small><strong>{amount(spending.data.total)}</strong><RevenueChart rows={spending.data.series} compact label="Your spending"/></>}</Panel></>;
}

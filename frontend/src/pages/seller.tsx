import {useState} from 'react';
import {NavLink,Link,Outlet} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {api,get,localDate,peso,queryString} from '../api/erd';
import {Empty,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {Table} from './admin';

export function SellerLayout(){return <div className="workspace"><aside><p className="eyebrow">Seller center</p><nav aria-label="Seller navigation"><NavLink to="/seller" end>Overview</NavLink><NavLink to="/seller/products">My products</NavLink><NavLink to="/seller/inventory">Inventory</NavLink><NavLink to="/seller/sales">Sales</NavLink><NavLink to="/seller/settlement">Settlement</NavLink></nav></aside><div className="workspace-body"><Outlet/></div></div>;}
export function SellerHome(){
  const metrics=useQuery({queryKey:['seller-summary'],queryFn:()=>get<{active:number;lowStock:number;paidUnits:number}>('/seller/summary')});
  return <><h1>Seller dashboard</h1><p className="muted">Manage your listings, upload photos, and see how your products are selling.</p><ErrorMessage error={metrics.error} retry={()=>void metrics.refetch()}/>{metrics.isPending&&<Loading/>}{metrics.data&&<div className="grid kpis"><div className="card">Active listings<strong>{metrics.data.active}</strong></div><div className="card">Low-stock listings<strong>{metrics.data.lowStock}</strong></div><div className="card">Units in paid orders<strong>{metrics.data.paidUnits}</strong></div></div>}<div className="actions"><Link className="button primary" to="/seller/products">Manage products</Link><Link className="button" to="/seller/inventory">Adjust stock</Link><Link className="button" to="/seller/sales">View sales</Link></div></>;
}
type Sale={id:string;name:string;sku:string;quantity:number;createdAt:string;netMerchandise:number;returnedUnits:number};
export function SellerSales(){
  const [page,setPage]=useState(1),[search,setSearch]=useState('');
  const path='/seller/sales'+queryString({page,search:search.trim()});
  const result=useQuery({queryKey:['seller-sales',path],queryFn:()=>api<Sale[]>(path)});
  return <><h1>My product sales</h1><p className="muted">Paid order lines for your products. Net merchandise excludes discounts and merchandise refunds.</p><div className="filters"><label>Search item<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label></div><ErrorMessage error={result.error} retry={()=>void result.refetch()}/>{result.isPending&&<Loading/>}{result.data?.data.length===0&&<Empty>No paid product sales match your search.</Empty>}{!!result.data?.data.length&&<Table<Sale> items={result.data.data} rowKey={r=>r.id} columns={[{title:'Item',render:r=>r.name},{title:'SKU',render:r=>r.sku},{title:'Order date',render:r=>localDate(r.createdAt)},{title:'Units sold',render:r=>r.quantity},{title:'Resalable returns',render:r=>r.returnedUnits},{title:'Net merchandise',render:r=>peso(r.netMerchandise)}]}/>}<Pagination meta={result.data?.meta} page={page} setPage={setPage}/></>;
}

import {useState,type FormEvent} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {api,get,send,queryString,peso,displayMethod,localDate,isAdminRole,type Address,type Method,type Product,type Quote} from '../api/erd';
import {useAction,useSession} from '../hooks/erd';
import {Confirm,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {ReturnsQueue,Table} from './admin';
import {fields} from './store';

const root='/admin/business';
type Customer={id:string;name:string;email:string;active:boolean;_count:{orders:number}};
type Transaction={id:string;orderId:string;customer:{name:string;email:string};method:Method;status:string;reference:string|null;amount:number;refunded:number;paidAt:string|null;createdAt:string};
function useList<T>(path:string){
  const [search,setSearch]=useState(''),[page,setPage]=useState(1);
  const params=queryString({page,search:search.trim()});
  return {search,searchFor:(s:string)=>{setSearch(s);setPage(1);},page,setPage,query:useQuery({queryKey:['business',path,params],queryFn:()=>api<T[]>(path+params)})};
}
export function Transactions({recent=false}:{recent?:boolean}){
  const [method,setMethod]=useState(''),[status,setStatus]=useState('');
  const path=root+'/transactions'+(recent?'?captured=true&limit=5':queryString({method,status}));
  const [search,setSearch]=useState(''),[page,setPage]=useState(1);
  const url=path+'&'+queryString({search:search.trim(),page}).slice(1);
  const q=useQuery({queryKey:['business',url],queryFn:()=>api<Transaction[]>(url)});
  return <section><h2>{recent?'Recent captured transactions':'Transactions'}</h2>{!recent&&<div className="filters"><label>Search transactions<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Reference, customer email or ID"/></label><label>Method<select value={method} onChange={e=>{setMethod(e.target.value);setPage(1);}}><option value="">All</option><option value="COD">Cash on delivery</option><option value="CARD_ONLINE">Card payment</option><option value="DEMO_ONLINE">Historical simulated payment</option></select></label><label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All</option>{['UNPAID','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED'].map(s=><option key={s}>{s}</option>)}</select></label></div>}
  <ErrorMessage error={q.error} retry={()=>void q.refetch()}/>{q.isPending&&<Loading/>}{q.data&&<Table items={q.data.data} rowKey={r=>r.id} columns={[{title:'Reference / ID',render:r=>r.reference??r.id},{title:'Customer',render:r=>r.customer.email},{title:'Method',render:r=>displayMethod(r.method)},{title:'Status',render:r=>r.status},{title:'Amount',render:r=>peso(r.amount)},{title:'Refunded',render:r=>peso(r.refunded)},{title:'Recorded',render:r=>localDate(r.paidAt??r.createdAt)}]}/>}{!recent&&<Pagination meta={q.data?.meta} page={page} setPage={setPage}/>}</section>;
}

type CustomerRecord={customer:Customer;orders:{id:string;total:number;status:string;createdAt:string}[];paidOrders:number;netSpending:number};
function CustomerDetails({id,close}:{id:string;close:()=>void}){
  const [page,setPage]=useState(1),[confirm,setConfirm]=useState(false);
  const q=useQuery({queryKey:['business','customer',id,page],queryFn:()=>api<CustomerRecord>(`${root}/customers/${id}?page=${page}`)});
  const change=useAction((active:boolean)=>send(`${root}/customers/${id}/status`,'PATCH',{active}));
  const data=q.data?.data;
  return <section className="card"><button type="button" onClick={close}>Back to customers</button><ErrorMessage error={q.error}/>{q.isPending&&<Loading/>}{data&&<><h2>{data.customer.name}</h2><p>{data.customer.email} · {data.customer.active?'Active':'Disabled'}</p><p>Paid orders: {data.paidOrders} · Net spending: {peso(data.netSpending)} · {data.paidOrders>1?'Returning customer':'Not a returning customer yet'}</p><button type="button" onClick={()=>setConfirm(true)}>{data.customer.active?'Disable account':'Enable account'}</button>{confirm&&<Confirm title={data.customer.active?'Disable this customer?':'Enable this customer?'} close={()=>setConfirm(false)} confirm={()=>change.mutate(!data.customer.active,{onSuccess:()=>setConfirm(false)})} pending={change.isPending} error={change.error}>{data.customer.active?'Existing sessions will be signed out. Order history is preserved.':'The customer will be able to sign in again.'}</Confirm>}<h3>Order history</h3><Table items={data.orders} rowKey={r=>r.id} columns={[{title:'Order',render:r=>r.id},{title:'Status',render:r=>r.status},{title:'Total',render:r=>peso(r.total)},{title:'Date',render:r=>localDate(r.createdAt)}]}/><Pagination meta={q.data?.meta} page={page} setPage={setPage}/></>}</section>;
}
export function Customers(){
  const list=useList<Customer>(root+'/customers');const [selected,select]=useState<string|null>(null);
  const admin=isAdminRole(useSession().data?.user.role);
  return <><h1>Customers</h1>{selected?<CustomerDetails key={selected} id={selected} close={()=>select(null)}/>:<><div className="filters"><label>Find a customer<input value={list.search} onChange={e=>list.searchFor(e.target.value)} placeholder="Name or email"/></label></div><ErrorMessage error={list.query.error}/>{list.query.isPending&&<Loading/>}{list.query.data&&<Table items={list.query.data.data} rowKey={r=>r.id} columns={[{title:'Name',render:r=>r.name},{title:'Email',render:r=>r.email},{title:'Status',render:r=>r.active?'Active':'Disabled'},{title:'Orders',render:r=>r._count.orders},...(admin?[{title:'Account',render:(r:Customer)=><button type="button" onClick={()=>select(r.id)}>View record</button>}]:[])]}/> }<Pagination meta={list.query.data?.meta} page={list.page} setPage={list.setPage}/></>}</>;
}

type SaleInput={customerId:string;address:Address;lines:{productId:string;quantity:number}[]};
type RecordedSale={id:string;status:string;total:number;createdAt:string;customer:{email:string}};
function RecordedSales(){
  const list=useList<RecordedSale>(root+'/sales');
  return <section><h2>Sales history</h2><div className="filters"><label>Search sales<input value={list.search} onChange={e=>list.searchFor(e.target.value)} placeholder="Customer email or order ID"/></label></div><ErrorMessage error={list.query.error}/>{list.query.isPending&&<Loading/>}{list.query.data&&<Table items={list.query.data.data} rowKey={r=>r.id} columns={[{title:'Order',render:r=>r.id},{title:'Customer',render:r=>r.customer.email},{title:'Status',render:r=>r.status},{title:'Total',render:r=>peso(r.total)},{title:'Recorded',render:r=>localDate(r.createdAt)}]}/>}<Pagination meta={list.query.data?.meta} page={list.page} setPage={list.setPage}/></section>;
}
type RefundRecord={id:string;amount:number;reason:string;refundedAt:string;payment:{orderId:string;method:Method}};
export function Refunds(){
  const list=useList<RefundRecord>(root+'/refunds');
  return <><h1>Refunds</h1><ReturnsQueue/><section><h2>Refund history</h2><div className="filters"><label>Search refunds<input value={list.search} onChange={e=>list.searchFor(e.target.value)} placeholder="Reason, customer email or order ID"/></label></div><ErrorMessage error={list.query.error}/>{list.query.isPending&&<Loading/>}{list.query.data&&<Table items={list.query.data.data} rowKey={r=>r.id} columns={[{title:'Order',render:r=>r.payment.orderId},{title:'Method',render:r=>displayMethod(r.payment.method)},{title:'Amount',render:r=>peso(r.amount)},{title:'Reason',render:r=>r.reason},{title:'Date',render:r=>localDate(r.refundedAt)}]}/>}<Pagination meta={list.query.data?.meta} page={list.page} setPage={list.setPage}/></section></>;
}
const addressFields=[['recipient','Recipient'],['street','Street address'],['city','City / municipality'],['province','Province'],['postalCode','Postal code'],['phone','Phone']] as const;
export function Sales(){
  const [customerSearch,findCustomer]=useState(''),[productSearch,findProduct]=useState(''),[productId,selectProduct]=useState('');
  const [lines,setLines]=useState<{product:Product;quantity:number}[]>([]);
  const [draft,setDraft]=useState<SaleInput|null>(null);
  const [review,setReview]=useState<{data:SaleInput;quote:Quote;key:string}|null>(null);
  const customers=useQuery({queryKey:['sale-customers',customerSearch],queryFn:()=>get<Customer[]>(root+'/customers'+queryString({search:customerSearch.trim(),limit:50,active:'true'}))});
  const products=useQuery({queryKey:['sale-products',productSearch],queryFn:()=>get<Product[]>('/products'+queryString({search:productSearch.trim(),limit:50}))});
  const quote=useAction((data:SaleInput)=>send<Quote>(root+'/sales/quote','POST',data));
  const save=useAction((r:NonNullable<typeof review>)=>send<{id:string;total:number;status:string}>(root+'/sales','POST',{...r.data,quoteToken:r.quote.quoteToken},r.key));
  function reviewSale(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=fields(e);const data:SaleInput={customerId:f.customerId,address:Object.fromEntries(addressFields.map(([key])=>[key,f[key]])) as Address,lines:lines.map(l=>({productId:l.product.id,quantity:l.quantity}))};setDraft(data);quote.mutate(data,{onSuccess:result=>setReview({data,quote:result,key:crypto.randomUUID()})});}
  return <><section className="card"><h1>Record a sale</h1><p>Create a cash-on-delivery order for an existing customer. Stock is reserved after saving; revenue is recognized after collection is confirmed in Orders.</p>
    {save.data?<p role="status">Order <strong>{save.data.id}</strong> recorded for {peso(save.data.total)}. <Link to="/admin/orders">Open orders</Link></p>:review?<><h2>Review order</h2><p>Merchandise {peso(review.quote.subtotal)} · Shipping {peso(review.quote.shipping)} · Tax {peso(review.quote.tax)}</p><p><strong>Total {peso(review.quote.total)}</strong></p><ErrorMessage error={save.error}/><div className="actions"><button type="button" disabled={save.isPending} onClick={()=>setReview(null)}>Back to edit</button><button type="button" className="primary" disabled={save.isPending} onClick={()=>save.mutate(review)}>Record order</button></div></>:<form onSubmit={reviewSale}>
      <label>Find customer<input value={customerSearch} onChange={e=>findCustomer(e.target.value)} placeholder="Name or email"/></label><ErrorMessage error={customers.error}/><label>Customer<select name="customerId" required defaultValue={draft?.customerId??''}><option value="" disabled>Select an active customer</option>{customers.data?.map(c=><option key={c.id} value={c.id}>{c.name} · {c.email}</option>)}</select></label>
      <fieldset><legend>Delivery address</legend>{addressFields.map(([key,label])=><label key={key}>{label}<input name={key} required defaultValue={draft?.address[key]??''} maxLength={key==='phone'?20:key==='postalCode'?4:200} pattern={key==='postalCode'?'[0-9]{4}':undefined}/></label>)}</fieldset>
      <fieldset><legend>Products</legend><label>Find product<input value={productSearch} onChange={e=>findProduct(e.target.value)} placeholder="Name or SKU"/></label><ErrorMessage error={products.error}/><label>Product<select value={productId} onChange={e=>selectProduct(e.target.value)}><option value="">Choose a product</option>{products.data?.filter(p=>p.stock>0&&!lines.some(l=>l.product.id===p.id)).map(p=><option key={p.id} value={p.id}>{p.name} · {peso(p.price)}</option>)}</select></label><button type="button" disabled={!productId||lines.length>=40} onClick={()=>{const product=products.data?.find(p=>p.id===productId);if(product&&!lines.some(l=>l.product.id===product.id))setLines([...lines,{product,quantity:1}]);selectProduct('');}}>Add line</button>
      {lines.map(l=><div key={l.product.id} className="actions"><label>{l.product.name} quantity<input type="number" required min="1" max={Math.min(l.product.stock,99)} value={l.quantity||''} onChange={e=>setLines(lines.map(row=>row.product.id===l.product.id?{...row,quantity:Number(e.target.value)}:row))}/></label><button type="button" onClick={()=>setLines(lines.filter(row=>row.product.id!==l.product.id))}>Remove</button></div>)}</fieldset>
      <ErrorMessage error={quote.error}/><button className="primary" disabled={quote.isPending||!lines.length}>Review total</button></form>}
  </section><RecordedSales/></>;
}

type Settings={name:string;shippingFee:number;taxBps:number};
export function BusinessSettings(){
  const q=useQuery({queryKey:['business','settings'],queryFn:()=>get<Settings>(root+'/settings')});
  const save=useAction((data:Settings)=>send<Settings>(root+'/settings','PUT',data));
  return <section className="card"><h1>Business settings</h1><p>Currency: Philippine peso (PHP). Changes to shipping and tax apply to new quotes.</p><ErrorMessage error={q.error}/>{q.isPending&&<Loading/>}{q.data&&<form key={`${q.data.name}/${q.data.shippingFee}/${q.data.taxBps}`} onSubmit={e=>{e.preventDefault();const f=fields(e);save.mutate({name:f.name,shippingFee:Math.round(Number(f.shipping)*100),taxBps:Math.round(Number(f.tax)*100)});}}><label>Business name<input name="name" required maxLength={200} defaultValue={q.data.name}/></label><label>Flat shipping fee (₱)<input type="number" name="shipping" min="0" max="100000" step="0.01" required defaultValue={q.data.shippingFee/100}/></label><label>Tax (%)<input type="number" name="tax" min="0" max="100" step="0.01" required defaultValue={q.data.taxBps/100}/></label><ErrorMessage error={save.error}/>{save.isSuccess&&<p role="status">Settings saved.</p>}<button className="primary" disabled={save.isPending}>Save settings</button></form>}</section>;
}

import {useState} from 'react';
import {Link,useNavigate,useParams,useSearchParams} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {api,get,localDate,peso,queryString,send} from '../api/erd';
import {Dialog,Empty,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {useAction} from '../hooks/erd';
import {Table} from './admin';
import {fields} from './store';

type Issuer={legalName:string;tin:string;registeredAddress:string};
type InvoiceRow={id:string;orderId:string;number:string;issuedAt:string;voidedAt:string|null};
type Invoice=InvoiceRow&{snapshot:{issuer:Issuer;buyer:{name:string;tin:string|null;address:string};lines:{name:string;sku:string;quantity:number;unitPrice:number;discount:number}[];subtotal:number;discount:number;shipping:number;tax:number;total:number}};

export function InvoiceRegister(){
  const [params]=useSearchParams(),navigate=useNavigate();
  const [page,setPage]=useState(1),[search,setSearch]=useState('');
  const issuer=useQuery({queryKey:['invoice-issuer'],queryFn:()=>get<Issuer|null>('/admin/sales-invoices/issuer')});
  const invoices=useQuery({queryKey:['invoice-register',page,search],queryFn:()=>api<InvoiceRow[]>('/admin/sales-invoices'+queryString({page,search:search.trim()}))});
  const save=useAction((input:Issuer)=>send('/admin/sales-invoices/issuer','PUT',input));
  const issue=useAction(({orderId,...input}:{orderId:string;number:string;buyerName?:string;buyerTin?:string;buyerAddress?:string})=>send<Invoice>(`/admin/sales-invoices/order/${orderId}`,'POST',input));
  return <><h1>Sales invoices</h1><p>Record a numbered invoice for a delivered, collected COD order. Enter a number from your approved invoicing series.</p><ErrorMessage error={issuer.error}/>{issuer.isPending&&<Loading/>}
    {issuer.isSuccess&&<section className="card"><h2>Registered business details</h2><form key={JSON.stringify(issuer.data)} onSubmit={e=>{e.preventDefault();const f=fields(e);save.mutate({legalName:f.legalName,tin:f.tin,registeredAddress:f.registeredAddress});}}>
      <label>Registered legal name<input name="legalName" defaultValue={issuer.data?.legalName} maxLength={200} required/></label><label>Registered TIN<input name="tin" defaultValue={issuer.data?.tin} placeholder="123-456-789-000" required/></label><label>Registered address<input name="registeredAddress" defaultValue={issuer.data?.registeredAddress} maxLength={200} required/></label><ErrorMessage error={save.error}/>{save.isSuccess&&<p role="status">Business details saved.</p>}<button disabled={save.isPending}>Save business details</button></form></section>}
    {issuer.data&&<section className="card"><h2>Issue invoice</h2><form onSubmit={e=>{e.preventDefault();const f=fields(e);issue.mutate({orderId:f.orderId.trim(),number:f.number,buyerName:f.buyerName.trim()||undefined,buyerTin:f.buyerTin.trim()||undefined,buyerAddress:f.buyerAddress.trim()||undefined},{onSuccess:doc=>navigate(`/admin/sales-invoices/${doc.id}`)});}}><label>Full order ID<input name="orderId" defaultValue={params.get('order')??''} required/></label><label>Invoice number<input name="number" maxLength={64} required/></label><label>Buyer name (optional)<input name="buyerName" maxLength={200}/></label><label>Buyer TIN (optional)<input name="buyerTin"/></label><label>Buyer billing address (optional)<input name="buyerAddress" maxLength={200}/></label><ErrorMessage error={issue.error}/><button className="primary" disabled={issue.isPending}>Issue invoice</button></form></section>}
    <h2>Invoice register</h2><label>Search by invoice number or full order ID<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><ErrorMessage error={invoices.error}/>{invoices.data&&<Table items={invoices.data.data} rowKey={r=>r.id} columns={[{title:'Number',render:r=><Link to={`/admin/sales-invoices/${r.id}`}>{r.number}</Link>},{title:'Order',render:r=>r.orderId.slice(0,8)},{title:'Date',render:r=>localDate(r.issuedAt)},{title:'Status',render:r=>r.voidedAt?'Voided':'Issued'}]}/>}<Pagination page={page} setPage={setPage} meta={invoices.data?.meta}/></>;
}

export function InvoiceDocument({admin=false}:{admin?:boolean}){
  const {id}=useParams(),[voiding,setVoiding]=useState(false);
  const query=useQuery({queryKey:['sales-invoice',admin,id],queryFn:()=>get<Invoice|null>(admin?`/admin/sales-invoices/${id}`:`/orders/${id}/invoice`)});
  const cancel=useAction((reason:string)=>send(`/admin/sales-invoices/${id}/void`,'PATCH',{reason}));
  if(query.isPending)return <Loading/>;
  if(query.error)return <ErrorMessage error={query.error} retry={()=>void query.refetch()}/>;
  const doc=query.data;if(!doc)return <Empty>No invoice has been issued for this order.</Empty>;
  const {issuer,buyer,lines,...totals}=doc.snapshot;
  return <><div className="actions no-print"><Link to={admin?'/admin/sales-invoices':`/orders/${doc.orderId}`}>← {admin?'Invoice register':'Back to order'}</Link><button onClick={()=>window.print()}>Print / save PDF</button>{admin&&!doc.voidedAt&&<button onClick={()=>{cancel.reset();setVoiding(true);}}>Void invoice</button>}</div>
    <article className="card receipt"><h1>Sales invoice</h1><p><strong>{doc.number}</strong> · {localDate(doc.issuedAt)}</p>{doc.voidedAt&&<p role="status"><strong>VOID</strong> · {localDate(doc.voidedAt)}</p>}<h2>{issuer.legalName}</h2><p>{issuer.registeredAddress}<br/>TIN: {issuer.tin}</p><p>Bill to: {buyer.name}<br/>{buyer.address}{buyer.tin&&<><br/>TIN: {buyer.tin}</>}</p><p>Order {doc.orderId.slice(0,8)} · Cash on delivery</p>
    <div className="table-scroll"><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Discount</th><th>Amount</th></tr></thead><tbody>{lines.map((i,index)=><tr key={index}><td>{i.name} <small>{i.sku}</small></td><td>{i.quantity}</td><td>{peso(i.unitPrice)}</td><td>{peso(i.discount)}</td><td>{peso(i.unitPrice*i.quantity-i.discount)}</td></tr>)}</tbody></table></div><div className="totals"><p>Subtotal <strong>{peso(totals.subtotal)}</strong></p><p>Discount <strong>−{peso(totals.discount)}</strong></p><p>Shipping <strong>{peso(totals.shipping)}</strong></p><p>Tax <strong>{peso(totals.tax)}</strong></p><p>Total <strong>{peso(totals.total)}</strong></p></div></article>
    {voiding&&<Dialog title="Void sales invoice" close={()=>setVoiding(false)}><p>The number and original invoice remain in the register.</p><form onSubmit={e=>{e.preventDefault();cancel.mutate(fields(e).reason,{onSuccess:()=>setVoiding(false)});}}><label>Reason<input name="reason" maxLength={200} required/></label><ErrorMessage error={cancel.error}/><button disabled={cancel.isPending}>Void invoice</button></form></Dialog>}</>;
}

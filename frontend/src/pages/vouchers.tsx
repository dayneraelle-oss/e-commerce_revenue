import {useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {api,localDate,peso,queryString,send} from '../api/erd';
import {useAction,useSession} from '../hooks/erd';
import {Empty,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {SoldBy} from '../components/sold-by';

type Offer={id:string;code:string;type:'FIXED'|'PERCENT';value:number;expiry:string};
type PublicVoucher=Offer&{seller:{id:string;name:string}};
type ManagedVoucher=Offer&{active:boolean;used:number;usageLimit:number|null};
const saving=(offer:Offer)=>offer.type==='PERCENT'?`${offer.value}% off`:`${peso(offer.value)} off`;
const manilaInput=(date:Date)=>new Date(date.getTime()+28_800_000).toISOString().slice(0,16);

export function Vouchers(){
  const [params,setParams]=useSearchParams(),session=useSession();
  const sellerId=params.get('sellerId')??undefined,raw=Number(params.get('page'));
  const page=Number.isInteger(raw)&&raw>=1&&raw<=100000?raw:1;
  const path='/vouchers'+queryString({sellerId,page,limit:12});
  const query=useQuery({queryKey:['vouchers',path],queryFn:()=>api<PublicVoucher[]>(path)});
  return <><h1>{sellerId?'Seller vouchers':'Vouchers'}</h1><p>Find seller discounts for your next order. One voucher per order, applied to eligible items from its seller.</p>
    {sellerId&&<div className="actions"><Link to={`/shops/${sellerId}`}>Back to storefront</Link><Link to="/vouchers">Browse all vouchers</Link></div>}
    <ErrorMessage error={query.error} retry={()=>void query.refetch()}/>{query.isPending&&<Loading/>}{query.data?.data.length===0&&<Empty>No active vouchers here right now.</Empty>}
    <div className="grid">{query.data?.data.map(offer=>{const checkout=`/checkout${queryString({voucher:offer.code})}`;return <article className="card" key={offer.id}><h2>{saving(offer)}</h2><p><SoldBy seller={offer.seller}/></p><p>Code: <strong>{offer.code}</strong></p><p>Expires {new Date(offer.expiry).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'})} (PH time)</p><div className="actions"><Link to={`/shops/${offer.seller.id}`}>Shop eligible items</Link>{session.data?.user.role==='CUSTOMER'?<Link className="button primary" to={checkout}>Use at checkout</Link>:session.data===null&&<Link to="/login" state={{returnTo:checkout}}>Sign in to use</Link>}</div></article>;})}</div>
    <Pagination page={page} meta={query.data?.meta} setPage={next=>{const updated=new URLSearchParams(params);if(next===1)updated.delete('page');else updated.set('page',String(next));setParams(updated);}}/>
  </>;
}

function VoucherEditor({voucher,close}:{voucher?:ManagedVoucher;close:()=>void}){
  const [type,setType]=useState(voucher?.type??'PERCENT');
  const save=useAction((input:{code:string;type:Offer['type'];value:number;expiry:string;usageLimit:number|null;active:boolean})=>send(voucher?`/seller/vouchers/${voucher.id}`:'/seller/vouchers',voucher?'PATCH':'POST',input));
  return <section className="card narrow"><h2>{voucher?'Edit voucher':'Create a voucher'}</h2><form onSubmit={e=>{
    e.preventDefault();const form=new FormData(e.currentTarget),value=Number(form.get('value')),limit=String(form.get('usageLimit'));
    save.mutate({code:String(form.get('code')).trim(),type,value:type==='FIXED'?Math.round(value*100):value,expiry:new Date(`${form.get('expiry')}:00+08:00`).toISOString(),usageLimit:limit?Number(limit):null,active:form.get('active')==='on'},{onSuccess:close});
  }}><fieldset disabled={save.isPending}><legend>Voucher details</legend>
    <label>Voucher code<input name="code" required minLength={2} maxLength={40} pattern="[A-Za-z0-9_\-]{2,40}" defaultValue={voucher?.code}/></label><small>Use letters, numbers, underscores or hyphens. Codes must be unique across ShopEase.</small>
    <label>Discount type<select value={type} onChange={e=>setType(e.target.value as Offer['type'])}><option value="PERCENT">Percentage</option><option value="FIXED">Fixed amount</option></select></label>
    <label>{type==='PERCENT'?'Discount (%)':'Discount (₱)'}<input key={type} name="value" type="number" required min={type==='PERCENT'?1:.01} max={type==='PERCENT'?100:1000000} step={type==='PERCENT'?1:.01} defaultValue={voucher?.type===type?(type==='FIXED'?voucher.value/100:voucher.value):undefined}/></label>
    <label>Expires (Philippine time)<input name="expiry" type="datetime-local" required defaultValue={manilaInput(voucher?new Date(voucher.expiry):new Date(Date.now()+7*86400000))}/></label>
    <label>Redemption limit (optional)<input name="usageLimit" type="number" min={Math.max(1,voucher?.used??0)} max={1000000} step={1} defaultValue={voucher?.usageLimit??undefined}/></label>
    <label className="check"><input name="active" type="checkbox" defaultChecked={voucher?.active??true}/>Active</label>
  </fieldset><ErrorMessage error={save.error}/><div className="actions"><button className="primary" disabled={save.isPending}>Save voucher</button><button type="button" disabled={save.isPending} onClick={close}>Cancel</button></div></form></section>;
}

export function SellerVouchers(){
  const [page,setPage]=useState(1),[editing,setEditing]=useState<ManagedVoucher|'new'|null>(null);
  const path='/seller/vouchers'+queryString({page,limit:12});
  const query=useQuery({queryKey:['seller-vouchers',path],queryFn:()=>api<ManagedVoucher[]>(path)});
  return <><div className="heading"><h1>My vouchers</h1><button className="primary" type="button" onClick={()=>setEditing('new')}>Create voucher</button></div><p>Set fixed-amount or percentage discounts for your own listings. Active vouchers appear in the customer’s Vouchers menu when your shop has items in stock.</p>
    {editing&&<VoucherEditor key={editing==='new'?'new':editing.id} voucher={editing==='new'?undefined:editing} close={()=>{if(editing==='new')setPage(1);setEditing(null);}}/>}
    <ErrorMessage error={query.error} retry={()=>void query.refetch()}/>{query.isPending&&<Loading/>}{query.data?.data.length===0&&<Empty>No vouchers yet.</Empty>}
    <div className="grid">{query.data?.data.map(voucher=><article className="card" key={voucher.id}><h2>{voucher.code}</h2><p>{saving(voucher)} · {voucher.active?new Date(voucher.expiry)<=new Date()?'Expired':voucher.usageLimit!==null&&voucher.used>=voucher.usageLimit?'Used up':'Active':'Inactive'}</p><p>Expires {localDate(voucher.expiry)} · {voucher.used}{voucher.usageLimit===null?'':` of ${voucher.usageLimit}`} redeemed</p><button type="button" onClick={()=>setEditing(voucher)}>Edit voucher</button></article>)}</div>
    <Pagination page={page} meta={query.data?.meta} setPage={setPage}/></>;
}

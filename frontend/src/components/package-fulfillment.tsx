import {useState} from 'react';
import {localDate,peso,send,type Address,type OrderPackage,type Status} from '../api/erd';
import {useAction} from '../hooks/erd';
import {ErrorMessage} from './erd-ui';

export const packageLabels={PENDING:'Awaiting packing',READY:'Packed and ready',SHIPPED:'In transit',DELIVERED:'Delivered',FAILED:'Delivery unsuccessful',REFUSED:'Delivery refused',RETURNING:'Returning to sender',RETURNED:'Returned to sender'};
const locationDate=new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});

export function PackageSummary({parcel,cancelled=false}:{parcel:OrderPackage;cancelled?:boolean}){
  return <><h3>{parcel.sellerName}</h3><p><strong>{cancelled?'Cancelled':packageLabels[parcel.status]}</strong></p>
    {parcel.items?.length?<ul>{parcel.items.map((item,i)=><li key={i}>{item.quantity} × {item.name}</li>)}</ul>:null}
    {parcel.carrier&&<p>Courier: {parcel.carrier} · Tracking number: {parcel.trackingNumber}</p>}
    {!cancelled&&parcel.lastLocation&&parcel.locationRecordedAt?<p>
      <strong>Last reported location:</strong> {parcel.lastLocation}<br/>
      <small>Recorded {locationDate.format(new Date(parcel.locationRecordedAt))} (Manila time)</small><br/>
      <a href={`https://www.google.com/maps/search/?${new URLSearchParams({api:'1',query:parcel.lastLocation})}`} target="_blank" rel="noreferrer">Open location in Google Maps</a>
    </p>:!cancelled&&['SHIPPED','RETURNING'].includes(parcel.status)?<p className="muted">No courier location has been recorded yet.</p>:null}
    {!cancelled&&<><p>Cash on delivery for this package: <strong>{peso(parcel.collectAmount)}</strong></p><small>Last updated {localDate(parcel.updatedAt)}</small></>}
  </>;
}

export function PackageFulfillment({parcel,orderId,orderStatus,scope,address}:{parcel:OrderPackage;orderId:string;orderStatus:Status;scope:'seller'|'admin';address?:Address|null}){
  const [decision,setDecision]=useState('');
  const action=useAction((body:Record<string,string>)=>send(`/${scope}/orders/${orderId}/shipments/${parcel.id}`,'PATCH',body));
  const open=['PROCESSING','SHIPPED'].includes(orderStatus),canPack=open&&(scope==='seller'||parcel.sellerId===null);
  const canVerify=open&&scope==='admin';
  const choices=parcel.status==='SHIPPED'?['DELIVERED','FAILED','REFUSED','RETURNING','RETURNED']:parcel.status==='FAILED'||parcel.status==='REFUSED'?['RETRY','RETURNING','RETURNED']:parcel.status==='RETURNING'?['RETURNED']:[];
  return <section className="card">
    <PackageSummary parcel={parcel} cancelled={orderStatus==='CANCELLED'}/>
    {address&&<p><strong>Ship to:</strong> {address.recipient}, {address.street}, {address.city}, {address.province} {address.postalCode} · {address.phone}</p>}
    {canPack&&parcel.status==='PENDING'&&<p><button type="button" disabled={action.isPending} onClick={()=>action.mutate({action:'READY'})}>Mark package packed</button></p>}
    {canPack&&parcel.status==='READY'&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);action.mutate({action:'DISPATCH',carrier:String(f.get('carrier')),trackingNumber:String(f.get('trackingNumber'))});}}>
      <label>Courier<input name="carrier" required maxLength={80}/></label><label>Tracking number<input name="trackingNumber" required maxLength={120}/></label>
      <button disabled={action.isPending}>Confirm handoff to courier</button>
    </form>}
    {canVerify&&['SHIPPED','RETURNING'].includes(parcel.status)&&<form key={parcel.locationRecordedAt??'no-location'} onSubmit={e=>{e.preventDefault();const location=String(new FormData(e.currentTarget).get('location'));action.mutate({action:'LOCATION',location});}}>
      <label>Courier-reported hub or city<input name="location" required maxLength={120} defaultValue={parcel.lastLocation??''} placeholder="e.g. Quezon City, Metro Manila"/></label>
      <small>Customers can see this location. Use a courier hub or city, not a private address.</small>
      <button disabled={action.isPending}>Save package location</button>
    </form>}
    {canVerify&&choices.length>0&&<form key={parcel.status} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),choice=String(f.get('decision')),reference=String(f.get('reference'));
      action.mutate(choice==='DELIVERED'||choice==='RETRY'?{action:choice,reference}:{action:'EXCEPTION',status:choice,reference},{onSuccess:()=>setDecision('')});
    }}><label>Courier-confirmed outcome<select name="decision" value={decision} onChange={e=>setDecision(e.target.value)} required><option value="">Choose an outcome</option>{choices.map(choice=><option key={choice} value={choice}>{choice==='RETRY'?'Arrange delivery retry':packageLabels[choice as keyof typeof packageLabels]}</option>)}</select></label>
      <label>Courier confirmation reference or note<input name="reference" required maxLength={200}/></label><button disabled={action.isPending}>Record package outcome</button>
    </form>}
    <ErrorMessage error={action.error}/>
  </section>;
}

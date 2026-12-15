import {useEffect,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {api,get,localDate,peso,queryString,send,type Order,type User} from '../api/erd';
import {Dialog,Empty,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {useAction,useAuthProviders} from '../hooks/erd';
import {Table} from './admin';
import {fields} from './store';

const alertLabels={unpaidDelivered:'Delivered orders awaiting cash confirmation',overdueRemittances:'Overdue COD remittances',deliveryFailures:'Delayed or failed customer notifications',courierExceptions:'Courier exceptions',staleCourierUpdates:'Stale courier tracking updates'};
const serviceLabels={passwordRecovery:'Password recovery email',orderEmail:'Order email',courier:'Automatic courier tracking',externalMonitor:'External monitoring access'};
export function OperationsHealth(){
  const status=useQuery({queryKey:['operations-health'],queryFn:()=>get<{alerts:Record<keyof typeof alertLabels,number>;services:Record<keyof typeof serviceLabels,boolean>}>('/admin/operations-health'),refetchInterval:60_000});
  return <section><h1>Operations health</h1><ErrorMessage error={status.error} retry={()=>void status.refetch()}/>{status.isPending&&<Loading/>}{status.data&&<>
    <div className="card"><h2>Items requiring attention</h2><ul>{(Object.keys(alertLabels) as (keyof typeof alertLabels)[]).map(key=><li key={key}>{alertLabels[key]}: <strong>{status.data!.alerts[key]}</strong></li>)}</ul></div>
    <div className="card"><h2>Service configuration</h2><p>Configured services still need a live delivery or integration check.</p><ul>{(Object.keys(serviceLabels) as (keyof typeof serviceLabels)[]).map(key=><li key={key}>{serviceLabels[key]}: {status.data!.services[key]?'Configured':'Not configured'}</li>)}</ul></div>
  </>}</section>;
}

type Payout={id:string;amount:number;reference:string;createdAt:string;reconciledAt:string|null};
type Settlement={balance:{netMerchandise:number;commission:number;paid:number;balance:number;earned:number;pending:number;available:number};payouts:Payout[]};
export function SettlementLedger({sellerId}:{sellerId?:string}){
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<Payout|null>(null);
  const path=(sellerId?`/admin/settlements/${sellerId}`:'/seller/settlement')+queryString({page});
  const query=useQuery({queryKey:['settlement',path],queryFn:()=>api<Settlement>(path)});
  const record=useAction((body:{amount:number;reference:string})=>send(`/admin/settlements/${sellerId}/payouts`,'POST',body));
  const reconcile=useAction(({id,...body}:{id:string;amount:number;statementReference:string})=>send(`/admin/settlements/${sellerId}/payouts/${id}/reconcile`,'PATCH',body));
  const data=query.data?.data;
  return <section className="card"><h2>Settlement ledger</h2><p>Sales are earned on delivery and collection. Payouts become available when COD cash is received and the remittance matches the amount collected.</p>
    <ErrorMessage error={query.error}/>{query.isPending&&<Loading/>}{data&&<><dl><dt>Net merchandise</dt><dd>{peso(data.balance.netMerchandise)}</dd><dt>Commission</dt><dd>{peso(data.balance.commission)}</dd><dt>Earned after commission</dt><dd>{peso(data.balance.earned)}</dd><dt>Pending reconciliation</dt><dd>{peso(data.balance.pending)}</dd><dt>Transfers recorded</dt><dd>{peso(data.balance.paid)}</dd><dt>Balance after transfers</dt><dd>{peso(data.balance.balance)}</dd><dt>Available for payout</dt><dd>{peso(data.balance.available)}</dd></dl>
      {sellerId&&data.balance.available>0&&<form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,f=fields(e);record.mutate({amount:Math.round(Number(f.amount)*100),reference:f.reference},{onSuccess:()=>form.reset()});}}>
        <p>Record this payout only after sending the transfer outside the app.</p><label>Transfer amount (₱)<input name="amount" type="number" min="0.01" max={Math.min(data.balance.available,100_000_000)/100} step="0.01" required/></label><label>Unique transfer reference<input name="reference" maxLength={200} required/></label>
        <ErrorMessage error={record.error}/><button className="primary" disabled={record.isPending}>Record completed transfer</button></form>}
      <Table items={data.payouts} rowKey={p=>p.id} columns={[{title:'Date recorded',render:p=>localDate(p.createdAt)},{title:'Reference',render:p=>p.reference},{title:'Amount',render:p=>peso(p.amount)},{title:'Reconciliation',render:p=>p.reconciledAt?localDate(p.reconciledAt):sellerId?<button onClick={()=>{reconcile.reset();setSelected(p);}}>Match statement</button>:'Pending'}]}/>
      {selected&&<Dialog title="Match seller payout to statement" close={()=>setSelected(null)}><form onSubmit={e=>{e.preventDefault();const f=fields(e);reconcile.mutate({id:selected.id,amount:Math.round(Number(f.amount)*100),statementReference:f.statementReference},{onSuccess:()=>setSelected(null)});}}><label>Amount on cashbook or bank statement (₱)<input type="number" name="amount" min="0.01" step="0.01" required/></label><label>Unique statement entry reference<input name="statementReference" required maxLength={200}/></label><ErrorMessage error={reconcile.error}/><button disabled={reconcile.isPending}>Reconcile payout</button></form></Dialog>}
      <Pagination page={page} setPage={setPage} meta={query.data?.meta}/></>}
  </section>;
}

export function SellerSettlements(){
  const [search,setSearch]=useState(''),[sellerId,setSellerId]=useState('');
  const users=useQuery({queryKey:['settlement-users',search],queryFn:()=>get<User[]>('/admin/users'+queryString({role:'SELLER',limit:50,search:search.trim()}))});
  return <><h1>Seller settlements</h1><label>Find a seller<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name or email"/></label>
    <ErrorMessage error={users.error}/><form onSubmit={e=>{e.preventDefault();setSellerId(fields(e).sellerId.trim());}}><label>Seller ID<input name="sellerId" list="settlement-sellers" required pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"/></label>
      <datalist id="settlement-sellers">{users.data?.map(user=><option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}</datalist><button>Open settlement</button></form>
    {sellerId&&<SettlementLedger key={sellerId} sellerId={sellerId}/>}</>;
}

type StaffOrder=Order&{courierShipmentId:string|null;courierLabelUrl:string|null;courierStatus:string|null;courierLabelPending:boolean};
function ShipmentRecovery({order,close}:{order:StaffOrder;close:()=>void}){
  const choices=[...(order.status==='PROCESSING'&&order.trackingNumber&&!order.deliveryIssue&&(!order.courierShipmentId||['LABEL_CREATED','VOIDED'].includes(order.courierStatus??''))?[{value:'VOID',label:'Void undispatched shipment and cancel order'}]:[]),...(!order.courierShipmentId&&order.status==='SHIPPED'?[{value:'ISSUE',label:'Record delivery exception'}]:[]),...(['FAILED','REFUSED'].includes(order.deliveryIssue??'')?[{value:'RETRY',label:'Arrange another delivery attempt'}]:[]),...(order.deliveryIssue&&(!order.courierShipmentId||order.deliveryIssue==='RETURNED')?[{value:'RECEIVE',label:'Confirm receipt of returned parcel'}]:[])];
  const [action,setAction]=useState(choices[0]?.value??'');
  const save=useAction((body:unknown)=>send(`/admin/orders/${order.id}/shipment-action`,'POST',body));
  return <Dialog title={`Resolve shipment · ${order.id.slice(0,8)}`} close={close}>{!choices.length?<p>Sync the courier first. A managed return must be confirmed by the courier before it can be received into stock.</p>:<form onSubmit={e=>{e.preventDefault();const f=fields(e);save.mutate({action,reason:f.reason,...(action==='ISSUE'?{issue:f.issue}:action==='RECEIVE'?{physicalReceipt:f.confirmed==='on',items:order.items.map(i=>({id:i.id,quantity:Number(f[i.id])}))}:{})},{onSuccess:close});}}>
    <label>Action<select value={action} onChange={e=>setAction(e.target.value)}>{choices.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
    {action==='ISSUE'&&<label>Exception<select name="issue"><option value="FAILED">Delivery failed</option><option value="REFUSED">Recipient refused</option><option value="RETURNING">Returning to sender</option></select></label>}
    {action==='VOID'&&<p>{order.courierShipmentId?'The courier must confirm the void before stock is released.':'Verify with the courier that the label was voided and the parcel was not dispatched before proceeding.'}</p>}
    {action==='RETRY'&&!order.courierShipmentId&&<p>Arrange the retry with your courier, then record it here.</p>}
    {action==='RECEIVE'&&<><label className="check"><input type="checkbox" name="confirmed" required/>I physically received and inspected this parcel</label>{order.items.map(i=><label key={i.id}>{i.name}: resalable units (up to {i.quantity})<input name={i.id} type="number" min="0" max={i.quantity} defaultValue="0" required/></label>)}</>}
    <label>Reason or courier reference<input name="reason" maxLength={200} required/></label><ErrorMessage error={save.error}/><button className="primary" disabled={save.isPending}>Save shipment action</button></form>}</Dialog>;
}
export function ShipmentTracking(){
  const location=useLocation(),providers=useAuthProviders(),courierEnabled=providers.data?.courier===true;
  const readStatus=(search:string):Order['status']=>{const status=new URLSearchParams(search).get('status');return status==='SHIPPED'||status==='DELIVERED'?status:'PROCESSING';};
  const [search,setSearch]=useState(()=>new URLSearchParams(location.search).get('search')??''),[page,setPage]=useState(1),[selected,setSelected]=useState<Order|null>(null);
  const [status,setStatus]=useState(()=>readStatus(location.search));
  useEffect(()=>{setSearch(new URLSearchParams(location.search).get('search')??'');setStatus(readStatus(location.search));setPage(1);},[location.search]);
  const path='/admin/orders'+queryString({status,search:search.trim(),page,legacyTracking:'true'});
  const [resolving,setResolving]=useState<StaffOrder|null>(null);
  const query=useQuery({queryKey:['tracking',path],queryFn:()=>api<StaffOrder[]>(path)});
  const save=useAction(({id,...details}:{id:string;carrier:string;trackingNumber:string})=>send(`/admin/orders/${id}/tracking`,'PATCH',details));
  const courier=useAction(({id,op}:{id:string;op:'courier-label'|'courier-sync'})=>send(`/admin/orders/${id}/${op}`,'POST'));
  return <><h1>Shipment tracking</h1><p>For seller packages, verify delivery in <Link to="/admin/orders">Orders and payments</Link>. This page handles orders with one centrally managed shipment.</p>{providers.data&&!courierEnabled&&<p className="muted">Automatic courier tools are unavailable. You can still enter tracking manually.</p>}<div className="filters"><label>Order ID or customer email<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><label>Order status<select value={status} onChange={e=>{setStatus(e.target.value as Order['status']);setPage(1);}}><option value="PROCESSING">Processing</option><option value="SHIPPED">Shipped</option><option value="DELIVERED">Delivered</option></select></label></div>
    <ErrorMessage error={query.error??courier.error??providers.error}/>{query.isPending&&<Loading/>}{query.data&&<Table items={query.data.data} rowKey={o=>o.id} columns={[{title:'Order',render:o=>o.id.slice(0,8)},{title:'Customer',render:o=>o.customer?.email},{title:'Carrier',render:o=>o.carrier??'—'},{title:'Tracking number',render:o=>o.trackingNumber??'—'},{title:'Shipment status',render:o=>o.deliveryIssue??(o.courierLabelPending?'Label confirmation pending':o.courierStatus??'—')},{title:'Action',render:o=><div className="actions">{o.courierShipmentId?<>{courierEnabled&&<button disabled={courier.isPending} onClick={()=>courier.mutate({id:o.id,op:'courier-sync'})}>Sync status</button>}{o.courierLabelUrl&&!o.deliveryIssue&&<a href={o.courierLabelUrl} target="_blank" rel="noreferrer">Open label</a>}</>:<>{!o.courierLabelPending&&!o.deliveryIssue&&<button onClick={()=>{save.reset();setSelected(o);}}>Edit tracking</button>}{courierEnabled&&o.status==='PROCESSING'&&!o.trackingNumber&&<button disabled={courier.isPending} onClick={()=>courier.mutate({id:o.id,op:'courier-label'})}>{o.courierLabelPending?'Retry label confirmation':'Create COD label'}</button>}</>}{!o.courierLabelPending&&(!o.courierShipmentId||courierEnabled||o.deliveryIssue==='RETURNED')&&(o.status==='SHIPPED'||o.status==='PROCESSING'&&o.trackingNumber)&&<button onClick={()=>setResolving(o)}>Resolve shipment</button>}</div>}]}/>}
    {resolving&&<ShipmentRecovery order={resolving} close={()=>setResolving(null)}/>}
    <Pagination page={page} setPage={setPage} meta={query.data?.meta}/>{selected&&<Dialog title={`Tracking · ${selected.id.slice(0,8)}`} close={()=>setSelected(null)}><form onSubmit={e=>{e.preventDefault();const f=fields(e);save.mutate({id:selected.id,carrier:f.carrier,trackingNumber:f.trackingNumber},{onSuccess:()=>setSelected(null)});}}>
      <label>Carrier<input name="carrier" maxLength={80} defaultValue={selected.carrier??''} required/></label><label>Tracking number<input name="trackingNumber" maxLength={120} defaultValue={selected.trackingNumber??''} required/></label><ErrorMessage error={save.error}/><button disabled={save.isPending} className="primary">Save tracking</button></form></Dialog>}</>;
}

type UnverifiedCost={id:string;orderId:string;name:string;sku:string;quantity:number};
type Zone={postalCode:string;name:string;shippingFee:number;enabled:boolean};
export function CodCoverage(){
  const [page,setPage]=useState(1),[search,setSearch]=useState(''),[edit,setEdit]=useState<Zone|true|null>(null);
  const query=useQuery({queryKey:['cod-coverage',page,search],queryFn:()=>api<{requireCodCoverage:boolean;fallbackFee:number;zones:Zone[]}>('/admin/cod-coverage'+queryString({page,search:search.trim()}))});
  const policy=useAction((requireCodCoverage:boolean)=>send('/admin/cod-coverage','PUT',{requireCodCoverage}));
  const save=useAction(({postalCode,...body}:Zone)=>send(`/admin/cod-coverage/${postalCode}`,'PUT',body));
  const data=query.data?.data,row=edit===true?null:edit;
  return <><h1>COD delivery coverage</h1><p>Enter the four-digit postal codes where your courier accepts cash on delivery. A listed rate overrides the default. Disabled postal codes are always blocked.</p>
    <ErrorMessage error={query.error??policy.error}/>{query.isPending&&<Loading/>}{data&&<><label className="check"><input type="checkbox" checked={data.requireCodCoverage} disabled={policy.isPending} onChange={e=>policy.mutate(e.target.checked)}/>Only accept orders to enabled postal codes</label><p>Default shipping if an unlisted code is allowed: {peso(data.fallbackFee)}.</p><div className="filters"><label>Find by postal code or name<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><button onClick={()=>{save.reset();setEdit(true);}}>Add postal code</button></div><Table items={data.zones} rowKey={z=>z.postalCode} columns={[{title:'Postal code',render:z=>z.postalCode},{title:'Area',render:z=>z.name},{title:'Shipping',render:z=>peso(z.shippingFee)},{title:'COD',render:z=>z.enabled?'Enabled':'Blocked'},{title:'Action',render:z=><button onClick={()=>{save.reset();setEdit(z);}}>Edit coverage</button>}]}/><Pagination page={page} setPage={setPage} meta={query.data?.meta}/></>}
    {edit&&<Dialog title={row?'Edit postal-code coverage':'Add postal-code coverage'} close={()=>setEdit(null)}><form onSubmit={e=>{e.preventDefault();const f=fields(e);save.mutate({postalCode:row?.postalCode??f.postalCode,name:f.name,shippingFee:Math.round(Number(f.fee)*100),enabled:f.enabled==='on'},{onSuccess:()=>setEdit(null)});}}><label>Postal code<input name="postalCode" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} defaultValue={row?.postalCode} readOnly={!!row} required/></label><label>Area name<input name="name" maxLength={200} defaultValue={row?.name} required/></label><label>Shipping fee (₱)<input name="fee" type="number" min="0" max="100000" step="0.01" defaultValue={row?(row.shippingFee/100).toFixed(2):undefined} required/></label><label className="check"><input type="checkbox" name="enabled" defaultChecked={row?.enabled??true}/>COD available</label><ErrorMessage error={save.error}/><button className="primary" disabled={save.isPending}>Save postal code</button></form></Dialog>}</>;
}

type StatementPreview={token:string;rows:{line:number;orderId:string;trackingNumber:string;reference:string;received:number|null;fee:number|null;expected:number|null;status:string}[]};
const statementStatus:Record<string,string>={READY:'Ready to import',INVALID:'Invalid fields',UNMATCHED:'Order not found',AMBIGUOUS:'Multiple matches',NOT_COLLECTED:'COD not collected',ALREADY_RECORDED:'Already recorded',EXISTING_CONFLICT:'Different remittance exists',VARIANCE:'Amounts do not match',DUPLICATE:'Repeated order in statement'};
function RemittanceImport(){
  const [csv,setCsv]=useState(''),[result,setResult]=useState(''),[fileError,setFileError]=useState<Error|null>(null);
  const preview=useAction((csv:string)=>send<StatementPreview>('/admin/cod-remittances/import/preview','POST',{csv}));
  const commit=useAction((body:{csv:string;token:string})=>send<{count:number;batchId:string}>('/admin/cod-remittances/import/commit','POST',body));
  const busy=preview.isPending||commit.isPending;
  function update(value:string){setCsv(value);preview.reset();commit.reset();setResult('');setFileError(null);}
  const reviewed=preview.data,ready=reviewed?.rows.filter(r=>r.status==='READY').length??0;
  return <section className="card"><h2>Import a courier statement</h2><p>Upload or paste a UTF-8 CSV with up to 100 rows. Use the full order ID, tracking number, or both. Enter amounts as whole centavos. Only rows marked ready are saved.</p><p><code>order_id,tracking_number,reference,received_centavos,fee_centavos</code></p>
    <label>Choose statement CSV<input disabled={busy} type="file" accept=".csv,text/csv" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>24000){update('');setFileError(new Error('Choose a CSV under 24 KB.'));return;}void file.text().then(update).catch(()=>{update('');setFileError(new Error('Could not read the statement.'));});}}/></label>
    <label>Statement CSV<textarea value={csv} onChange={e=>update(e.target.value)} disabled={busy} maxLength={24000} rows={5}/></label><ErrorMessage error={fileError??preview.error??commit.error}/><button disabled={busy||!csv.trim()} onClick={()=>{commit.reset();setResult('');preview.mutate(csv);}}>Preview matches</button>
    {reviewed&&<><p>{ready} ready · {reviewed.rows.length-ready} skipped</p><Table items={reviewed.rows} rowKey={r=>String(r.line)} columns={[{title:'Line',render:r=>r.line},{title:'Order / tracking',render:r=>r.trackingNumber||r.orderId},{title:'Reference',render:r=>r.reference},{title:'Expected',render:r=>r.expected===null?'—':peso(r.expected)},{title:'Credited / fee',render:r=>r.received===null||r.fee===null?'—':`${peso(r.received)} / ${peso(r.fee)}`},{title:'Result',render:r=>statementStatus[r.status]??r.status}]}/><button className="primary" disabled={busy||!ready||!!commit.error} onClick={()=>commit.mutate({csv,token:reviewed.token},{onSuccess:r=>{preview.reset();setResult(`Imported ${r.count} matched remittance${r.count===1?'':'s'}.`);}})}>Import {ready} matched rows</button></>}
    {result&&<p role="status">{result}</p>}</section>;
}

type CodRow={id:string;orderId:string;amount:number;paidAt:string;variance:number|null;remittance:{reference:string;received:number;fee:number;note:string|null;revision:number}|null};
function CorrectRemittance({row,close}:{row:CodRow;close:()=>void}){
  const original=row.remittance!;
  const [page,setPage]=useState(1);
  type Revision={revision:number;reason:string;createdAt:string;before:{received:number;fee:number;reference:string;note:string|null};after:{received:number;fee:number;reference:string;note:string|null}};
  const history=useQuery({queryKey:['cod-history',row.id,page],queryFn:()=>api<Revision[]>(`/admin/cod-remittances/${row.id}/corrections`+queryString({page}))});
  const save=useAction((body:unknown)=>send(`/admin/cod-remittances/${row.id}`,'PATCH',body));
  return <Dialog title="Correct COD remittance" close={close}><form onSubmit={e=>{e.preventDefault();const f=fields(e);save.mutate({revision:original.revision,received:Math.round(Number(f.received)*100),fee:Math.round(Number(f.fee)*100),reference:f.reference,note:f.note.trim()||undefined,reason:f.reason},{onSuccess:close});}}>
    <label>Cash credited (₱)<input name="received" type="number" min="0" step="0.01" defaultValue={(original.received/100).toFixed(2)} required/></label><label>Withheld fee (₱)<input name="fee" type="number" min="0" step="0.01" defaultValue={(original.fee/100).toFixed(2)} required/></label><label>Statement reference<input name="reference" maxLength={200} defaultValue={original.reference} required/></label><label>Discrepancy explanation<input name="note" maxLength={200} defaultValue={original.note??''}/></label><label>Reason for correction<input name="reason" maxLength={200} required/></label><ErrorMessage error={save.error}/><button disabled={save.isPending}>Save correction</button>
  </form><h3>Correction history</h3><ErrorMessage error={history.error}/>{history.data?.data.map(r=><article key={r.revision}><strong>Revision {r.revision} · {localDate(r.createdAt)}</strong><p>{r.reason}</p><p>{r.before.reference}: {peso(r.before.received)} received, {peso(r.before.fee)} fee {r.before.note&&`(${r.before.note})`} → {r.after.reference}: {peso(r.after.received)} received, {peso(r.after.fee)} fee {r.after.note&&`(${r.after.note})`}</p></article>)}<Pagination page={page} setPage={setPage} meta={history.data?.meta}/></Dialog>;
}
export function CodRemittances(){
  const [page,setPage]=useState(1),[state,setState]=useState('open'),[selected,setSelected]=useState<CodRow|null>(null);
  const [correcting,setCorrecting]=useState<CodRow|null>(null);
  const path='/admin/cod-remittances'+queryString({page,state});
  const query=useQuery({queryKey:['cod-remittances',path],queryFn:()=>api<CodRow[]>(path)});
  const record=useAction(({id,...body}:{id:string;received:number;fee:number;reference:string;note?:string})=>send(`/admin/cod-remittances/${id}`,'POST',body));
  return <><h1>COD remittances</h1><p>Compare the cash credited plus any withheld courier fee with the amount collected. Use cashbook or courier statement references.</p><label>Match status<select value={state} onChange={e=>{setState(e.target.value);setPage(1);}}><option value="">All</option><option value="open">Awaiting remittance</option><option value="matched">Matched</option><option value="variance">Discrepancy</option></select></label>
    <ErrorMessage error={query.error}/>{query.isPending&&<Loading/>}{query.data&&<Table items={query.data.data} rowKey={r=>r.id} columns={[{title:'Order',render:r=>r.orderId.slice(0,8)},{title:'Collected',render:r=>peso(r.amount)},{title:'Received',render:r=>r.remittance?peso(r.remittance.received):'—'},{title:'Fee',render:r=>r.remittance?peso(r.remittance.fee):'—'},{title:'Variance',render:r=>r.variance===null?'—':peso(r.variance)},{title:'Statement',render:r=>r.remittance?<>{r.remittance.reference}{r.remittance.note&&` · ${r.remittance.note}`} <button onClick={()=>setCorrecting(r)}>Correct or view history</button></>:<button onClick={()=>{record.reset();setSelected(r);}}>Record remittance</button>}]}/>}
    {correcting&&<CorrectRemittance row={correcting} close={()=>setCorrecting(null)}/>}<RemittanceImport/>
    <Pagination page={page} setPage={setPage} meta={query.data?.meta}/>{selected&&<Dialog title="Record COD remittance" close={()=>setSelected(null)}><form onSubmit={e=>{e.preventDefault();const f=fields(e);record.mutate({id:selected.id,received:Math.round(Number(f.received)*100),fee:Math.round(Number(f.fee)*100),reference:f.reference,note:f.note.trim()||undefined},{onSuccess:()=>setSelected(null)});}}><p>Expected collection: {peso(selected.amount)}</p><label>Cash credited (₱)<input name="received" type="number" min="0" max="1000000" step="0.01" required/></label><label>Withheld fee (₱)<input name="fee" type="number" min="0" max="1000000" step="0.01" defaultValue="0" required/></label><label>Statement reference<input name="reference" required maxLength={200}/></label><label>Discrepancy explanation<input name="note" maxLength={200}/></label><ErrorMessage error={record.error}/><button disabled={record.isPending}>Save reconciliation</button></form></Dialog>}</>;
}
export function OrderCosts(){
  const [page,setPage]=useState(1),[selected,setSelected]=useState<UnverifiedCost|null>(null);
  const query=useQuery({queryKey:['unverified-order-costs',page],queryFn:()=>api<UnverifiedCost[]>('/admin/order-costs'+queryString({page}))});
  const save=useAction(({id,...body}:{id:string;unitCost:number;reason:string})=>send(`/admin/order-costs/${id}`,'PATCH',body));
  return <><h1>Unverified order costs</h1><p>Use the historical supplier receipt or cost record. Updating the current product cost only affects future orders.</p><ErrorMessage error={query.error}/>{query.isPending&&<Loading/>}{query.data?.meta?.total===0&&<Empty>All paid order costs are verified.</Empty>}
    {query.data?.data.length? <Table items={query.data.data} rowKey={r=>r.id} columns={[{title:'Order',render:r=>r.orderId.slice(0,8)},{title:'Item',render:r=>`${r.name} · ${r.sku}`},{title:'Units',render:r=>r.quantity},{title:'Action',render:r=><button onClick={()=>{save.reset();setSelected(r);}}>Verify cost</button>}]}/>:null}
    <Pagination page={page} setPage={setPage} meta={query.data?.meta}/>{selected&&<Dialog title={`Verify cost · ${selected.name}`} close={()=>setSelected(null)}><form onSubmit={e=>{e.preventDefault();const f=fields(e);save.mutate({id:selected.id,unitCost:Math.round(Number(f.cost)*100),reason:f.reason},{onSuccess:()=>setSelected(null)});}}><label>Historical unit cost (₱)<input name="cost" type="number" min="0" max="1000000" step="0.01" required/></label><label>Source or reason<input name="reason" maxLength={200} required/></label><ErrorMessage error={save.error}/><button className="primary" disabled={save.isPending}>Save verified cost</button></form></Dialog>}</>;
}

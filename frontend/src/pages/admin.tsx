import {useEffect,useState,type ReactNode} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link,useLocation} from 'react-router-dom';
import {Icon} from '../components/commerce-icons';
import {api,get,send,queryString,peso,localDate,displayMethod,uploadPhoto,productPhotoUrl,isAdminRole,type Category,type Product,type Order,type Payment,type User,type ReturnRequest} from '../api/erd';
import {useAction,useSession} from '../hooks/erd';
import {Confirm,Dialog,Empty,ErrorMessage,Loading,Pagination,statuses} from '../components/erd-ui';
import {fields} from './store';
import {PackageFulfillment} from '../components/package-fulfillment';

type Row={id:string;[key:string]:unknown};
type Column<T>={title:string;render:(row:T)=>ReactNode};
export function Table<T>({items,columns,rowKey}:{items:T[];columns:Column<NoInfer<T>>[];rowKey:(row:NoInfer<T>,index:number)=>string}){
  if(!items.length) return <Empty>No records match your filters.</Empty>;
  return <div className="table-scroll card table-card"><table><thead><tr>{columns.map(c=><th key={c.title} scope="col">{c.title}</th>)}</tr></thead><tbody>{items.map((row,i)=><tr key={rowKey(row,i)}>{columns.map(c=><td key={c.title}>{c.render(row)}</td>)}</tr>)}</tbody></table></div>;
}
type Option={value:string;label:string};
function useGrid<T>(path:string,refetchInterval?:number){
  const {search:locationSearch}=useLocation();const [page,setPage]=useState(1),[search,setSearch]=useState(()=>new URLSearchParams(locationSearch).get('search')??''),[filter,setFilter]=useState<Record<string,string>>({});
  useEffect(()=>{setSearch(new URLSearchParams(locationSearch).get('search')??'');setPage(1);},[locationSearch]);
  const url=path+queryString({page,search:search.trim(),...filter});const query=useQuery({queryKey:['grid',url],queryFn:()=>api<T[]>(url),refetchInterval});
  return {query,page,setPage,search,setSearch:(v:string)=>{setSearch(v);setPage(1);},filter,setFilter:(key:string,value:string)=>{setFilter(old=>({...old,[key]:value}));setPage(1);}};
}
function Grid<T extends {id:string}>({grid,columns,filters=[]}:{grid:ReturnType<typeof useGrid<T>>;columns:Column<T>[];filters?:{key:string;label:string;options:Option[]}[]}){
  const {query,page,setPage,search,setSearch,filter,setFilter}=grid;
  return <><div className="filters"><label>Search<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search records"/></label>{filters.map(f=><label key={f.key}>{f.label}<select value={filter[f.key]??''} onChange={e=>setFilter(f.key,e.target.value)}><option value="">All</option>{f.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>)}</div><ErrorMessage error={query.error} retry={()=>void query.refetch()}/>{query.isPending&&<Loading/>}{query.data&&<Table items={query.data.data} columns={columns} rowKey={r=>r.id}/>}<Pagination meta={query.data?.meta} page={page} setPage={setPage}/></>;
}
type Field={name:string;label:string;kind?:'number'|'check'|'select'|'date'|'url'|'textarea';options?:Option[];optional?:boolean;min?:number;max?:number;step?:string;defaultValue?:string;pesos?:boolean};
const active:Field={name:'active',label:'Active',kind:'check'};
const activeFilter={key:'active',label:'Visibility',options:[{value:'true',label:'Active'},{value:'false',label:'Archived'}]};
const dateInput=(v:unknown)=>typeof v==='string'?new Date(new Date(v).getTime()+28_800_000).toISOString().slice(0,16):'';
const photoTypes='image/jpeg,image/png,image/webp';
const checkPhoto=(file:File|null)=>file&&(!photoTypes.split(',').includes(file.type)||!file.size||file.size>4*1024*1024)?new Error('Choose a JPEG, PNG or WebP photo up to 4 MB.'):null;
function EditFrame({inline,title,close,children}:{inline?:boolean;title:string;close:()=>void;children:ReactNode}){return inline?<section className="se-panel se-product-editor"><div className="se-panel-head"><h2>{title}</h2><button type="button" aria-label="Close product editor" onClick={close}>×</button></div>{children}</section>:<Dialog title={title} close={close}>{children}</Dialog>;}
function EditForm({title,form,row,path,close,allowPhoto=false,inline=false}:{title:string;form:Field[];row?:Row;path:string;close:()=>void;allowPhoto?:boolean;inline?:boolean}){
  const action=useAction((body:Record<string,unknown>)=>send<Row>(row?`${path}/${row.id}`:path,row?'PATCH':'POST',body));
  const photo=useAction(({id,file}:{id:string;file:File})=>uploadPhoto(id,file));
  const [file,setFile]=useState<File|null>(null),[savedId,setSavedId]=useState<string|null>(null),[fileError,setFileError]=useState<Error|null>(null);
  const pending=action.isPending||photo.isPending;
  const picker=<label>Product photo (optional)<input name="productPhoto" type="file" accept={photoTypes} disabled={pending} onChange={e=>{const selected=e.target.files?.[0]??null;const error=checkPhoto(selected);setFileError(error);setFile(error?null:selected);photo.reset();}}/></label>;
  if(savedId) return <EditFrame inline={inline} title={title} close={pending?()=>{}:close}><p role="status">Product details saved. {pending?'Uploading photo…':'You can retry the photo upload or close this form.'}</p>{!pending&&picker}<ErrorMessage error={fileError??photo.error}/><div className="actions"><button type="button" className="primary" disabled={pending||!file||!!fileError} onClick={()=>{if(file)photo.mutate({id:savedId,file},{onSuccess:close});}}>Retry photo upload</button><button type="button" disabled={pending} onClick={close}>Done</button></div></EditFrame>;
  return <EditFrame inline={inline} title={title} close={pending?()=>{}:close}><form onSubmit={e=>{e.preventDefault();if(pending||fileError)return;const values=fields(e);const body=Object.fromEntries(form.map(f=>{const value=values[f.name];return [f.name,f.kind==='check'?value==='on':f.kind==='number'?value===''?null:f.pesos?Math.round(Number(value)*100):Number(value):f.kind==='date'?new Date(`${value}:00+08:00`).toISOString():f.kind==='url'?value||null:value];}));action.mutate(body,{onSuccess:saved=>{if(!file){close();return;}setSavedId(saved.id);photo.mutate({id:saved.id,file},{onSuccess:close});}});}}>{inline&&allowPhoto&&<div className="se-image-picker"><Icon name="box" size={24}/>{picker}</div>}{form.map(f=>{
    const raw=f.name==='cost'&&row?.costKnown===false?'':row?.[f.name]??f.defaultValue,value=f.pesos&&typeof raw==='number'?(raw/100).toFixed(2):raw;return f.kind==='check'?<label className="check" key={f.name}><input name={f.name} type="checkbox" defaultChecked={value!==false}/>{f.label}</label>:<label key={f.name}>{f.label}{f.kind==='select'?<select name={f.name} defaultValue={String(value??'')} required={!f.optional}><option value="" disabled>Choose…</option>{f.options?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:f.kind==='textarea'?<textarea name={f.name} defaultValue={String(value??'')} required={!f.optional}/>:<input name={f.name} type={f.kind==='date'?'datetime-local':f.kind??'text'} defaultValue={f.kind==='date'?dateInput(value):String(value??'')} required={!f.optional} min={f.min} max={f.max} step={f.step??(f.kind==='number'?'1':undefined)}/>}</label>;
  })}{allowPhoto&&!inline&&<><small>SKU means Stock Keeping Unit: a unique product code, such as MUG-BLUE-01.</small>{picker}<small>Choose a JPEG, PNG or WebP from your gallery or files, up to 4 MB.</small></>}<ErrorMessage error={fileError??action.error}/><button className="primary" disabled={pending||!!fileError}>{inline?'Save product':'Save'}</button></form></EditFrame>;
}
function DeleteDialog({path,row,verb,close}:{path:string;row:Row;verb:string;close:()=>void}){
  const action=useAction(()=>send(`${path}/${row.id}`,'DELETE'));
  return <Confirm title={`${verb} this record?`} close={close} confirm={()=>action.mutate(undefined,{onSuccess:close})} pending={action.isPending} error={action.error}>{verb==='Archive'?'The record will be hidden from active use. Historical data is preserved.':'This keeps the expense on record and excludes it from financial reports.'}</Confirm>;
}
const moneyField=(name:string,label:string,min=0):Field=>({name,label,kind:'number',min});
const moneyCol=(key:string,label:string):Column<Row>=>({title:label,render:r=>key==='cost'&&r.costKnown===false?'Unknown':peso(Number(r[key]))});
const col=(key:string,label:string):Column<Row>=>({title:label,render:r=>String(r[key]??'—')});
const visibility:Column<Row>={title:'Visibility',render:r=><span className="badge">{r.active?'Active':'Archived'}</span>};
type ListingChange='price'|'stock'|'visibility';
function ListingEditor({product,mode,close}:{product:Product;mode:ListingChange;close:()=>void}){
  const price=useAction((amount:number)=>send(`/admin/products/${product.id}`,'PATCH',{price:amount}));
  const stock=useAction((input:{quantityDelta:number;reason:string})=>send('/admin/inventory/adjustments','POST',{productId:product.id,...input}));
  const visibility=useAction(()=>send(`/admin/products/${product.id}`,'PATCH',{active:!product.active}));
  const [validation,setValidation]=useState<Error|null>(null);
  if(mode==='visibility') return <Confirm title={product.active?'Hide this product?':'Publish this product?'} close={close} confirm={()=>visibility.mutate(undefined,{onSuccess:close})} pending={visibility.isPending} error={visibility.error}>
    {product.active?`${product.name} will be removed from the storefront. Existing orders are preserved.`:`${product.name} will appear on the storefront${product.stock?'':' as out of stock until you add stock'}.`}
  </Confirm>;
  if(mode==='price') return <Dialog title={`Change price · ${product.name}`} close={close}><form onSubmit={e=>{e.preventDefault();price.mutate(Math.round(Number(fields(e).price)*100),{onSuccess:close});}}>
    <label>Selling price (₱)<input name="price" type="number" min="0" max="1000000" step="0.01" required defaultValue={(product.price/100).toFixed(2)}/></label>
    <ErrorMessage error={price.error}/><button className="primary" disabled={price.isPending}>Save price</button>
  </form></Dialog>;
  return <Dialog title={`Adjust stock · ${product.name}`} close={close}><p>Current stock: {product.stock} units.</p><form onSubmit={e=>{
    e.preventDefault();const data=fields(e),quantityDelta=Number(data.change);
    if(!quantityDelta){setValidation(new Error('Enter a positive or negative stock change.'));return;}
    setValidation(null);stock.mutate({quantityDelta,reason:data.reason},{onSuccess:close});
  }}>
    <label>Stock change (units)<input name="change" type="number" step="1" min={-Math.min(100000,product.stock)} max="100000" required/></label><small>Use a positive number to add stock or a negative number to remove it.</small>
    <label>Reason<input name="reason" maxLength={200} required/></label>
    <ErrorMessage error={validation??stock.error}/><button className="primary" disabled={stock.isPending}>Save stock</button>
  </form></Dialog>;
}
function PhotoEditor({product,close}:{product:Product;close:()=>void}){
  const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState<string|null>(null),[validation,setValidation]=useState<Error|null>(null);
  const upload=useAction((value:File)=>uploadPhoto(product.id,value));
  const remove=useAction(()=>send(`/admin/products/${product.id}/photo`,'DELETE'));
  useEffect(()=>{if(!file){setPreview(null);return;}const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url);},[file]);
  const url=preview??productPhotoUrl(product),pending=upload.isPending||remove.isPending;
  return <Dialog title={`Photo for ${product.name}`} close={close}>
    {url&&<img className="photo-preview" src={url} alt={file?'Selected photo preview':product.name} referrerPolicy="no-referrer"/>}
    <form onSubmit={e=>{e.preventDefault();if(file)upload.mutate(file,{onSuccess:close});}}>
      <label>Choose a product photo<input type="file" accept={photoTypes} disabled={pending} onChange={e=>{const selected=e.target.files?.[0]??null;upload.reset();remove.reset();const error=checkPhoto(selected);setValidation(error);setFile(error?null:selected);}}/></label>
      <small>JPEG, PNG or WebP, up to 4 MB. The new photo replaces the current upload.</small><ErrorMessage error={validation??upload.error??remove.error}/>
      <div className="actions"><button className="primary" disabled={!file||pending}>{upload.isPending?'Uploading…':'Upload photo'}</button>{product.photo&&<button type="button" disabled={pending} onClick={()=>remove.mutate(undefined,{onSuccess:close})}>Remove uploaded photo</button>}</div>
    </form>
  </Dialog>;
}
function AssignSeller({product,close}:{product:Product;close:()=>void}){
  const [search,setSearch]=useState('');
  const users=useQuery({queryKey:['seller-directory',search],queryFn:()=>get<User[]>('/admin/users'+queryString({role:'SELLER',search:search.trim(),limit:50}))});
  const action=useAction((sellerId:string|null)=>send(`/admin/products/${product.id}`,'PATCH',{sellerId}));
  const options=users.data?.filter(user=>user.active)??[];
  return <Dialog title={`Assign seller · ${product.name}`} close={close}><form onSubmit={e=>{e.preventDefault();action.mutate(fields(e).seller||null,{onSuccess:close});}}><label>Find a seller<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name or email"/></label><ErrorMessage error={users.error}/><label>Owner<select key={`${users.dataUpdatedAt}`} name="seller" defaultValue={product.sellerId??''}><option value="">Store-managed</option>{product.sellerId&&!options.some(user=>user.id===product.sellerId)&&<option value={product.sellerId}>{product.seller?.name??'Current seller'}</option>}{options.map(user=><option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}</select></label><small>Ownership is locked after the first order.</small><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending||users.isPending}>Save ownership</button></form></Dialog>;
}
const rowProduct=(r:Row)=>r as unknown as Product;
export function Resource({kind,embedded=false}:{kind:'products'|'categories'|'expenses'|'coupons';embedded?:boolean}){
  const [edit,setEdit]=useState<Row|true|null>(embedded?true:null),[del,setDel]=useState<Row|null>(null);const path=`/admin/${kind}`;
  const {search}=useLocation();useEffect(()=>{if(kind==='products'&&new URLSearchParams(search).get('edit')==='new')setEdit(true);},[search,kind]);
  const [photo,setPhoto]=useState<Product|null>(null),[owner,setOwner]=useState<Product|null>(null);
  const [listing,setListing]=useState<{product:Product;mode:ListingChange}|null>(null);
  const user=useSession().data?.user;
  const sellerProducts=kind==='products'&&user?.role==='SELLER';
  const canAssign=isAdminRole(user?.role);
  const grid=useGrid<Row>(path);const cats=useQuery({queryKey:['categories'],queryFn:()=>get<Category[]>('/categories'),enabled:kind==='products'});
  const options=cats.data?.map(c=>({value:c.id,label:c.name}))??[];
  if(typeof edit==='object'&&edit?.categoryId&&!options.some(o=>o.value===edit.categoryId)) options.push({value:String(edit.categoryId),label:'Current archived category'});
  const configs:Record<typeof kind,{title:string;singular:string;form:Field[];columns:Column<Row>[];filters?:Parameters<typeof Grid<Row>>[0]['filters']}>={
    products:{title:'Products',singular:'product',form:[{name:'name',label:'Name'},{name:'sku',label:'SKU'},{name:'description',label:'Description',kind:'textarea',optional:true},{name:'categoryId',label:'Category',kind:'select',options},moneyField('price','Price (centavos)'),moneyField('cost','Unit cost (centavos)'),{name:'imageUrl',label:'HTTPS image URL',kind:'url',optional:true},{name:'videoUrl',label:'Direct HTTPS video URL (MP4 or WebM, optional)',kind:'url',optional:true},active],columns:[col('name','Product'),col('sku','SKU'),moneyCol('price','Price'),moneyCol('cost','Cost'),col('stock','Stock'),visibility],filters:[activeFilter,{key:'categoryId',label:'Category',options},{key:'lowStock',label:'Stock',options:[{value:'true',label:'At or below 5'}]}]},
    categories:{title:'Categories',singular:'category',form:[{name:'name',label:'Name'},active],columns:[col('name','Category'),visibility],filters:[activeFilter]},
    expenses:{title:'Expenses',singular:'expense',form:[{name:'category',label:'Category'},moneyField('amount','Amount (centavos)',1),{name:'incurredAt',label:'Incurred at (Manila time)',kind:'date'},{name:'description',label:'Description',kind:'textarea'}],columns:[col('category','Category'),col('description','Description'),moneyCol('amount','Amount'),{title:'Incurred',render:r=>localDate(String(r.incurredAt))}]},
    coupons:{title:'Coupons',singular:'coupon',form:[{name:'code',label:'Code'},{name:'type',label:'Type',kind:'select',options:[{value:'FIXED',label:'Fixed centavos'},{value:'PERCENT',label:'Percentage'}]},moneyField('value','Value (centavos or whole percent)',1),{name:'expiry',label:'Expires at (Manila time)',kind:'date'},{...moneyField('usageLimit','Usage limit (optional)',1),optional:true},active],columns:[col('code','Code'),col('type','Type'),{title:'Value',render:r=>r.type==='FIXED'?peso(Number(r.value)):`${r.value}%`},col('used','Used'),col('usageLimit','Usage limit'),{title:'Expiry',render:r=>localDate(String(r.expiry))},visibility],filters:[activeFilter]}
  };const config=configs[kind];
  const verb=kind==='expenses'?'Void':'Archive';
  const creatingProduct=kind==='products'&&edit===true;
  const sellerForm=sellerProducts?config.form.filter(f=>!['cost','imageUrl'].includes(f.name)).map(f=>f.name==='price'?{...f,label:'Price (₱)',step:'0.01',max:1000000,pesos:true}:f.name==='sku'?{...f,label:'Product code (SKU)'}:f):config.form;
  const form=creatingProduct?sellerForm.map(f=>f.name==='categoryId'&&options.length===1?{...f,defaultValue:options[0].value}:f).concat({...moneyField('openingStock','Starting stock (units)'),max:100000,defaultValue:'0'}):sellerForm;
  const extra:Column<Row>[]=kind!=='products'?[]:[{title:'Photo',render:r=>{const url=productPhotoUrl(rowProduct(r));return url?<img className="photo-thumb" src={url} alt={String(r.name)} loading="lazy" referrerPolicy="no-referrer"/>:'—';}},...(canAssign?[{title:'Seller',render:(r:Row)=>rowProduct(r).seller?.name??'Store-managed'}]:[])];
  const columns=sellerProducts?config.columns.filter(c=>c!==visibility&&c.title!=='Cost').concat({title:'Availability',render:r=>{
    const product=rowProduct(r);return <span className="badge">{!product.active?'Hidden':product.category?.active===false?'Category hidden':product.stock>0?'In stock':'Out of stock'}</span>;
  }}):config.columns;
  const editor=edit&&<EditForm key={edit===true?'new':edit.id} inline={embedded} title={`${edit===true?'Add':'Edit'} ${config.singular}`} form={form} row={edit===true?undefined:edit} path={path} close={()=>setEdit(null)} allowPhoto={sellerProducts}/>;
  const list=<>
    <div className="heading">{embedded?<h2>Products ({grid.query.data?.meta?.total??0})</h2>:<h1>{sellerProducts?'My products':config.title}</h1>}<button type="button" className="primary" disabled={kind==='products'&&!options.length} onClick={()=>setEdit(true)}>Add {config.singular}</button></div>
    {sellerProducts&&<p className="muted">Upload photos, update prices and stock, or choose which products appear on the storefront.</p>}
    <ErrorMessage error={cats.error} retry={()=>void cats.refetch()}/>{kind==='products'&&cats.isSuccess&&!cats.data.length&&<p>No active categories are available. {sellerProducts?'Ask the store administrator to add one.':<Link to="/admin/categories">Add a category</Link>}</p>}
    <Grid grid={grid} filters={embedded?[activeFilter]:config.filters} columns={[...embedded?columns.filter(c=>c.title!=='SKU'):columns,...extra,{title:'Actions',render:r=>{
      const product=rowProduct(r),open=(mode:ListingChange)=>setListing({product,mode});
      if(embedded)return <button type="button" onClick={()=>setEdit(r)}>Edit</button>;
      return <div className="actions">
        <button type="button" onClick={()=>setEdit(r)}>{sellerProducts?'Edit product':'Edit'}</button>
        {kind==='products'&&<button type="button" onClick={()=>setPhoto(product)}>{sellerProducts?(product.photo?'Manage photo':'Add photo'):'Manage photo'}</button>}
        {sellerProducts?<><button type="button" onClick={()=>open('price')}>Change price</button><button type="button" onClick={()=>open('stock')}>Adjust stock</button><button type="button" disabled={!product.active&&product.category?.active===false} onClick={()=>open('visibility')}>{product.active?'Hide':'Publish'}</button></>:<>
          {kind==='products'&&canAssign&&<button type="button" onClick={()=>setOwner(product)}>Assign seller</button>}
          {(r.active!==false||kind==='expenses')&&<button type="button" onClick={()=>setDel(r)}>{verb}</button>}
        </>}
      </div>;
    }}]}/>
    {!embedded&&editor}
    {del&&<DeleteDialog path={path} row={del} verb={verb} close={()=>setDel(null)}/>}
    {photo&&<PhotoEditor product={photo} close={()=>setPhoto(null)}/>}
    {owner&&<AssignSeller product={owner} close={()=>setOwner(null)}/>}
    {listing&&<ListingEditor product={listing.product} mode={listing.mode} close={()=>setListing(null)}/>}
  </>;
  return embedded?<div className="se-seller-products"><section className="se-panel">{list}</section>{editor}</div>:list;
}

const optionList=(values:readonly string[])=>values.map(value=>({value,label:value.replaceAll('_',' ')}));
export function Inventory(){
  const grid=useGrid<Row>('/admin/inventory/movements'),[open,setOpen]=useState(false);const [lookup,setLookup]=useState('');
  const products=useQuery({queryKey:['inventory-products',lookup],queryFn:()=>get<Product[]>('/admin/products'+queryString({search:lookup.trim(),limit:100}))});
  const adjust=useAction((body:unknown)=>send('/admin/inventory/adjustments','POST',body));
  const options=products.data?.map(p=>({value:p.id,label:`${p.sku} — ${p.name} (${p.stock})`}))??[];
  return <><div className="heading"><h1>Inventory ledger</h1><button className="primary" onClick={()=>{adjust.reset();setOpen(true);}}>Adjust stock</button></div><Grid grid={grid} filters={[{key:'productId',label:'Product',options}]} columns={[{title:'Product',render:r=>(r.product as Product)?.sku??String(r.productId)},col('quantityDelta','Change'),col('reason','Reason'),{title:'Date',render:r=>localDate(String(r.createdAt))}]}/>{open&&<Dialog title="Adjust stock" close={()=>setOpen(false)}><form onSubmit={e=>{e.preventDefault();const f=fields(e);adjust.mutate({productId:f.productId,quantityDelta:Number(f.quantityDelta),reason:f.reason},{onSuccess:()=>setOpen(false)});}}><label>Filter products<input value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="Find by SKU or name"/></label><ErrorMessage error={products.error}/><label>Product<select name="productId" required defaultValue=""><option value="" disabled>Choose…</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label><label>Adjustment (positive or negative)<input type="number" name="quantityDelta" min="-100000" max="100000" required/></label><label>Reason<input name="reason" maxLength={200} required/></label><ErrorMessage error={adjust.error}/><button className="primary" disabled={adjust.isPending}>Apply adjustment</button></form></Dialog>}</>;
}
function EditUserAccount({user,close}:{user:User;close:()=>void}){
  const save=useAction((body:{name:string;active:boolean})=>send(`/admin/users/${user.id}`,'PATCH',body));
  return <Dialog title={`Edit account for ${user.name}`} close={save.isPending?()=>{}:close}>
    <p>{user.email}</p><p>Deactivating an account signs the user out on all devices and blocks future sign-ins until reactivated.</p>
    <form onSubmit={e=>{e.preventDefault();const f=fields(e);save.mutate({name:f.name,active:f.active==='true'},{onSuccess:close});}}>
      <label>Display name<input name="name" required maxLength={200} defaultValue={user.name}/></label>
      <label>Account status<select name="active" defaultValue={String(user.active)}><option value="true">Active</option><option value="false">Inactive</option></select></label>
      <ErrorMessage error={save.error}/><button className="primary" disabled={save.isPending}>Save account</button>
    </form>
  </Dialog>;
}
export function Users(){
  const grid=useGrid<User&{signedIn:boolean}>('/admin/users',30_000),me=useSession();
  const [editing,setEditing]=useState<User|null>(null),[account,setAccount]=useState<User|null>(null);
  const action=useAction((role:string)=>send(`/admin/users/${editing?.id}/role`,'PATCH',{role}));
  const roles=optionList(['CUSTOMER','SELLER','STAFF','ADMIN','SUPER_ADMIN']);
  const superAdmin=me.data?.user.role==='SUPER_ADMIN',assignable=roles.filter(r=>superAdmin||!['ADMIN','SUPER_ADMIN'].includes(r.value));
  return <><div className="heading"><h1>Users</h1><button type="button" disabled={grid.query.isFetching} onClick={()=>void grid.query.refetch()}>Refresh sign-in status</button></div><p>Signed in means the user has a valid session. They may not be actively using ShopEase.</p>
    <Grid grid={grid} filters={[{key:'role',label:'Role',options:roles},{key:'signedIn',label:'Sign-in status',options:[{value:'true',label:'Signed in'},{value:'false',label:'Signed out'}]}]} columns={[
      {title:'Name',render:r=>r.name},{title:'Email',render:r=>r.email},{title:'Role',render:r=>r.role},
      {title:'Account status',render:r=>r.active?'Active':'Inactive'},{title:'Sign-in status',render:r=>r.signedIn?'Signed in':'Signed out'},
      {title:'Actions',render:r=>r.id!==me.data?.user.id&&(superAdmin||!isAdminRole(r.role))&&<div className="actions">{superAdmin&&<button onClick={()=>setAccount(r)}>Edit account</button>}<button onClick={()=>{action.reset();setEditing(r);}}>Change role</button></div>}
    ]}/>
    {account&&<EditUserAccount user={account} close={()=>setAccount(null)}/>}
    {editing&&<Dialog title={`Change role for ${editing.name}`} close={()=>setEditing(null)}><p>This revokes the user's sessions.</p><form onSubmit={e=>{e.preventDefault();action.mutate(fields(e).role,{onSuccess:()=>setEditing(null)});}}><label>Role<select name="role" defaultValue={editing.role}>{assignable.map(r=><option key={r.value} value={r.value}>{r.label}</option>)}</select></label><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending}>Confirm role change</button></form></Dialog>}
  </>;
}
export function Audit(){const grid=useGrid<Row>('/admin/audit-logs');return <><h1>Audit log</h1><Grid grid={grid} columns={[{title:'Timestamp',render:r=>new Date(String(r.timestamp)).toLocaleString('en-PH',{timeZone:'Asia/Manila'})},col('action','Action'),col('entityType','Entity'),col('entityId','Record ID'),col('actorId','Actor ID')]}/></>;}

async function submitRefund(payment:Payment,body:unknown){
  const slot=`erd:pending-cash-refund:${payment.id}`;
  const serialized=JSON.stringify(body);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized))),n=>n.toString(16).padStart(2,'0')).join('');
  const prior=sessionStorage.getItem(slot);
  const saved=prior?JSON.parse(prior) as {digest:string;key:string}:undefined;
  if(saved&&saved.digest!==digest)throw new Error('A prior submission has an uncertain result. Retry it with the original details before starting another refund for this payment.');
  const key=saved?.key??crypto.randomUUID();
  sessionStorage.setItem(slot,JSON.stringify({digest,key}));
  try{
    const result=await send(`/admin/payments/${payment.id}/refunds`,'POST',body,key);
    sessionStorage.removeItem(slot);
    return result;
  }catch(error){
    const status=(error as {status?:number})?.status;
    if(status&&status>=400&&status<500)sessionStorage.removeItem(slot);
    throw error;
  }
}
function RefundForm({order,payment,close}:{order:Order;payment:Payment;close:()=>void}){
  const action=useAction((body:unknown)=>submitRefund(payment,body));
  if(payment.method!=='COD')return <Dialog title="Historical payment" close={close}><p>Only cash-on-delivery payments can be refunded in Operations.</p></Dialog>;
  return <Dialog title="Record cash refund / accept return" close={close}><p>Record the refund after disbursing cash.</p><form onSubmit={e=>{e.preventDefault();const f=fields(e);const lines=order.items.map(i=>({orderItemId:i.id,amount:Number(f[`amount-${i.id}`]||0),resalableQuantity:Number(f[`qty-${i.id}`]||0)})).filter(i=>i.amount||i.resalableQuantity);action.mutate({reason:f.reason,shipping:Number(f.shipping||0),tax:Number(f.tax||0),physicalReturnAccepted:f.physicalReturnAccepted==='on',lines},{onSuccess:close});}}><label>Reason<input name="reason" required maxLength={200}/></label>{order.items.map(i=><fieldset key={i.id}><legend>{i.name} ({i.quantity} × {peso(i.unitPrice)})</legend><label>Merchandise refund (centavos)<input name={`amount-${i.id}`} type="number" min="0" max={i.unitPrice*i.quantity-i.discount} defaultValue="0"/></label><label>Resalable units physically received<input name={`qty-${i.id}`} type="number" min="0" max={i.quantity} defaultValue="0" disabled={order.status!=='DELIVERED'}/></label></fieldset>)}<label>Shipping refund (centavos)<input name="shipping" type="number" min="0" max={order.shipping} defaultValue="0"/></label><label>Tax refund (centavos)<input name="tax" type="number" min="0" max={order.tax} defaultValue="0"/></label><label className="check"><input type="checkbox" name="physicalReturnAccepted"/>I have accepted the resalable physical return</label><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending}>Save cash refund</button></form></Dialog>;
}
function Fulfillment(){
  const [selected,setSelected]=useState<string|null>(null),[editing,setEditing]=useState<Payment|null>(null),[confirm,setConfirm]=useState<{label:string;path:string;method:string;body?:unknown}|null>(null);
  type ManagedOrder=Order&{courierShipmentId?:string|null;courierLabelPending?:boolean;canEnableSellerFulfillment?:boolean};
  const me=useSession(),grid=useGrid<ManagedOrder>('/admin/orders');const order=grid.query.data?.data.find(o=>o.id===selected);const next=order?statuses[statuses.indexOf(order.status)+1]:undefined;
  const shipmentManaged=!!(order?.courierShipmentId||order?.courierLabelPending||order?.deliveryIssue);
  const hasPackages=!!order?.shipments?.length;
  const canCancel=order&&!shipmentManaged&&!order.trackingNumber&&['PENDING','CONFIRMED','PROCESSING'].includes(order.status)&&!order.shipments?.some(p=>p.status!=='PENDING'&&p.status!=='READY')&&!order.payments.some(p=>p.paidAt||p.method==='CARD_ONLINE'&&p.attempt>0&&p.status==='UNPAID');
  const canAdvance=order&&next&&next!=='CANCELLED'&&!shipmentManaged&&(!hasPackages||next==='CONFIRMED'||next==='PROCESSING')&&(next!=='SHIPPED'||!order.payments.some(p=>p.method!=='COD'&&!p.paidAt));
  const action=useAction((a:NonNullable<typeof confirm>)=>send(a.path,a.method,a.body));
  const close=()=>{setSelected(null);setEditing(null);setConfirm(null);action.reset();};
  return <><h1>Orders and payments</h1><Grid grid={grid} filters={[{key:'status',label:'Order status',options:optionList(statuses)},{key:'method',label:'Method',options:[{value:'COD',label:'Cash on delivery'},{value:'CARD_ONLINE',label:'Historical card payment'},{value:'DEMO_ONLINE',label:'Historical simulated payment'}]},{key:'paymentStatus',label:'Payment status',options:optionList(['UNPAID','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED'])}]} columns={[{title:'Order',render:o=>o.id.slice(0,8)},{title:'Customer',render:o=>o.customer?.email},{title:'Date',render:o=>localDate(o.createdAt)},{title:'Status',render:o=>o.status},{title:'Payment',render:o=>o.payments[0]?.status},{title:'Total',render:o=>peso(o.total)},{title:'Actions',render:o=><button onClick={()=>setSelected(o.id)}>Review</button>}]}/>
  {order&&!editing&&!confirm&&<Dialog title={`Order ${order.id.slice(0,8)}`} close={close}>
    <p>{order.customer?.name} · {order.customer?.email}</p><p>{order.address.recipient}, {order.address.street}, {order.address.city}, {order.address.province} {order.address.postalCode} · {order.address.phone}</p>
    <ul>{order.items.map(i=><li key={i.id}>{i.quantity} × {i.name} · {peso(i.unitPrice*i.quantity-i.discount)}</li>)}</ul><p>Total {peso(order.total)} · {order.status}</p>
    {order.canEnableSellerFulfillment&&<p><button type="button" onClick={()=>setConfirm({label:'Enable seller fulfillment?',path:`/admin/orders/${order.id}/seller-fulfillment`,method:'POST'})}>Enable seller fulfillment</button></p>}
    {hasPackages&&<section><h3>Seller packages</h3><p>Record each package’s outcome after checking with its courier. Confirm order-level COD only after verifying all packages and collections.</p>{order.shipments?.some(p=>p.status==='RETURNED')&&<p role="status">A package was returned. Reconcile partial collections separately; this order cannot be marked fully paid.</p>}{order.shipments?.map(parcel=><PackageFulfillment key={parcel.id} parcel={parcel} orderId={order.id} orderStatus={order.status} scope="admin"/>)}</section>}
    {isAdminRole(me.data?.user.role)&&order.status==='DELIVERED'&&order.payments.some(p=>p.method==='COD'&&p.paidAt)&&<Link to={`/admin/sales-invoices?order=${order.id}`}>Open invoice register</Link>}
    <div className="actions">{canAdvance&&<button onClick={()=>setConfirm({label:`Move order to ${next}?`,path:`/admin/orders/${order.id}/status`,method:'PATCH',body:{status:next}})}>Mark {next.toLowerCase()}</button>}{canCancel&&<button onClick={()=>setConfirm({label:'Cancel this order?',path:`/admin/orders/${order.id}/status`,method:'PATCH',body:{status:'CANCELLED'}})}>Cancel order</button>}{(shipmentManaged||order.trackingNumber)&&['PROCESSING','SHIPPED','DELIVERED'].includes(order.status)&&<Link className="button" to={`/admin/tracking?search=${order.id}&status=${order.status}`}>Open shipment tracking</Link>}</div>
    {order.payments.map(p=><section key={p.id}><h3>{displayMethod(p.method)} · {p.status}</h3><p>{peso(p.amount)}{p.paidAt&&` · collected ${localDate(p.paidAt)}`}</p>{p.refunds.map(r=><p key={r.id}>{localDate(r.refundedAt)} · {peso(r.amount)} · {r.reason}</p>)}<div className="actions">{p.method==='COD'&&p.status==='UNPAID'&&order.status==='DELIVERED'&&<button onClick={()=>setConfirm({label:'Confirm cash was collected?',path:`/admin/orders/${order.id}/confirm-payment`,method:'POST'})}>Confirm collected COD</button>}{p.method==='COD'&&p.paidAt&&isAdminRole(me.data?.user.role)&&<button onClick={()=>setEditing(p)}>Record refund / return</button>}</div></section>)}
  </Dialog>}{order&&editing&&<RefundForm order={order} payment={editing} close={()=>setEditing(null)}/>} {confirm&&<Confirm title={confirm.label} close={()=>{action.reset();setConfirm(null);}} pending={action.isPending} error={action.error} confirm={()=>action.mutate(confirm,{onSuccess:()=>setConfirm(null)})}>This action updates the order and records it in the audit log.</Confirm>}</>;
}
type AdminReturn=ReturnRequest&{orderItem:{name:string;quantity:number;unitPrice:number;discount:number;order:{id:string;payments:Payment[]}}};
export function ReturnsQueue(){
  const grid=useGrid<AdminReturn>('/admin/returns');
  const [selected,setSelected]=useState<AdminReturn|null>(null);
  const action=useAction((op:{path:string;method:string;body:unknown})=>op.method==='POST'&&p?submitRefund(p,op.body):send(op.path,op.method,op.body));
  const item=selected?.orderItem,p=item?.order.payments.find(p=>p.paidAt&&p.method==='COD');
  return <section><h2>Return requests</h2><Grid grid={grid} filters={[{key:'status',label:'Return status',options:optionList(['REQUESTED','APPROVED','REJECTED','COMPLETED'])}]} columns={[
    {title:'Order',render:r=>r.orderItem.order.id.slice(0,8)},{title:'Item',render:r=>`${r.quantity} × ${r.orderItem.name}`},{title:'Reason',render:r=>r.reason},{title:'Status',render:r=>r.status},{title:'Action',render:r=>['REQUESTED','APPROVED'].includes(r.status)?<button onClick={()=>{action.reset();setSelected(r);}}>{r.status==='REQUESTED'?'Review request':'Record received return'}</button>:r.decisionNote}
  ]}/>{selected&&item&&<Dialog title={`Return: ${item.name}`} close={()=>setSelected(null)}><p>{selected.quantity} unit(s) · {selected.reason}</p>{!p?<p>This is a historical order. Operations can record refunds only for collected cash-on-delivery payments.</p>:selected.status==='REQUESTED'?<form onSubmit={e=>{e.preventDefault();const f=fields(e);action.mutate({path:`/admin/returns/${selected.id}`,method:'PATCH',body:{status:f.status,decisionNote:f.note}},{onSuccess:()=>setSelected(null)});}}><label>Decision<select name="status"><option value="APPROVED">Approve</option><option value="REJECTED">Reject</option></select></label><label>Message to customer<textarea name="note" required maxLength={200}/></label><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending}>Save decision</button></form>:<form onSubmit={e=>{e.preventDefault();const f=fields(e),amount=Number(f.amount),resalableQuantity=Number(f.restock);action.mutate({path:`/admin/payments/${p.id}/refunds`,method:'POST',body:{reason:f.reason,returnRequestId:selected.id,physicalReturnAccepted:true,lines:amount||resalableQuantity?[{orderItemId:selected.orderItemId,amount,resalableQuantity}]:[]}},{onSuccess:()=>setSelected(null)});}}><p>Disburse any cash refund before recording it.</p><label>Reason<input name="reason" maxLength={200} required/></label><label>Merchandise refund (centavos)<input name="amount" type="number" min="0" max={Math.floor((item.quantity*item.unitPrice-item.discount)/item.quantity)*selected.quantity+Math.min((item.quantity*item.unitPrice-item.discount)%item.quantity,selected.quantity)} defaultValue="0" required/></label><label>Resalable units<input name="restock" type="number" min="0" max={selected.quantity} defaultValue={selected.quantity} required/></label><label className="check"><input type="checkbox" required/>I physically received these items and verified their condition</label><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending}>Complete return</button></form>}</Dialog>}</section>;
}
export function AdminOrders(){const me=useSession();return <><Fulfillment/>{isAdminRole(me.data?.user.role)&&<ReturnsQueue/>}</>;}
export function StaffHome(){return <><h1>Operations dashboard</h1><p>Inventory and fulfillment tools</p><div className="grid">{[['products','Products'],['categories','Categories'],['orders','Orders and payments'],['inventory','Inventory ledger']].map(([path,label])=><Link className="card" key={path} to={`/admin/${path}`}>{label} →</Link>)}</div><LowStock/></>;}
export function LowStock(){const q=useQuery({queryKey:['low-stock'],queryFn:()=>api<Product[]>('/admin/products?active=true&lowStock=true&limit=8')});return <section><h2>Low-stock alerts</h2><ErrorMessage error={q.error} retry={()=>void q.refetch()}/>{q.isPending&&<Loading/>}{q.data&&<><p>{q.data.meta?.total??0} products with 5 or fewer units on hand. <Link to="/admin/products">Manage products</Link></p><Table items={q.data.data} rowKey={r=>r.id} columns={[{title:'Product',render:r=>r.name},{title:'SKU',render:r=>r.sku},{title:'Stock',render:r=>r.stock}]}/></>}</section>;}

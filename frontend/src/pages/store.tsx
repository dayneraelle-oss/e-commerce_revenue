import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Link,useLocation,useNavigate,useParams,useSearchParams} from 'react-router-dom';
import {useMutation,useQuery} from '@tanstack/react-query';
import {api,get,send,ApiError,isAdminRole,type Cart,type Category,type Order,type Product,type Session,type SignupRole,peso,displayMethod,localDate,queryString,type Address,type Method,type Status,type SavedAddress,type Quote,productPhotoUrl} from '../api/erd';
import {afterSignIn,requestedPage} from '../auth-navigation';
import {useAction,useSession,useSessionUpdate} from '../hooks/erd';
import {Confirm,Dialog,Empty,ErrorMessage,Loading,Pagination,statuses} from '../components/erd-ui';
import {GoogleSignIn} from '../components/google-sign-in';
import {SoldBy} from '../components/sold-by';
import '../auth.css';

export function Home(){return <><section className="hero"><p className="eyebrow">The ERD storefront</p><h1>Shop the everyday essentials.</h1><p>Browse our collection, see what’s in stock, and track your orders in one place.</p><div className="actions"><Link className="button primary" to="/products">Browse products →</Link><Link className="button" to="/discover">Explore Discover</Link></div></section><Catalog featured/></>;}
export function AddToCart({product,chooseQuantity=false}:{product:Product;chooseQuantity?:boolean}){
  const [quantity,setQuantity]=useState(1);
  const navigate=useNavigate();
  const add=useAction(({count}:{count:number;checkout?:boolean})=>send('/cart/items','POST',{productId:product.id,quantity:count}));
  const disabled=product.stock<=0||add.isPending;
  function addItem(count:number,checkout=false){
    if(disabled)return;
    add.mutate({count,checkout},{onSuccess:()=>{if(checkout)navigate('/checkout');}});
  }
  return <>
    {chooseQuantity?<form onSubmit={e=>{e.preventDefault();addItem(quantity,(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='checkout');}}><label>Quantity<input type="number" min={1} max={Math.min(99,product.stock)} value={quantity} onChange={e=>setQuantity(e.target.valueAsNumber||1)} disabled={disabled} required/></label><div className="actions"><button type="submit" disabled={disabled}>Add to cart</button><button type="submit" value="checkout" className="primary" disabled={disabled}>Order now</button></div></form>:<div className="actions"><button type="button" aria-label={`Add ${product.name} to cart`} disabled={disabled} onClick={()=>addItem(1)}>Add to cart</button><button type="button" className="primary" aria-label={`Order ${product.name} now`} disabled={disabled} onClick={()=>addItem(1,true)}>Order now</button></div>}
    <ErrorMessage error={add.error}/>{add.isSuccess&&!add.variables.checkout&&<p role="status">Added to cart. <Link to="/cart">View cart</Link></p>}
  </>;
}
export function ListingPhoto({item}:{item:Product}){
  const url=productPhotoUrl(item),[failed,setFailed]=useState<string|null>(null);
  return url&&failed!==url?<img src={url} alt={item.name} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(url)}/>:<span aria-hidden="true">{item.name[0]}</span>;
}
function ProductCard({item,canOrder=false}:{item:Product;canOrder?:boolean}){return <article className="card product"><Link to={`/products/${item.id}`} className="product-image" aria-label={`View ${item.name}`}><ListingPhoto item={item}/></Link><p className="eyebrow">{item.category?.name}</p><h3><Link to={`/products/${item.id}`}>{item.name}</Link></h3><SoldBy seller={item.seller}/><p><strong>{peso(item.price)}</strong> <span className="badge">{item.stock?`${item.stock} in stock`:'Out of stock'}</span></p>{canOrder&&<AddToCart product={item}/>}</article>;}
export function SellerShop(){const {sellerId}=useParams();return <Catalog key={sellerId} sellerId={sellerId}/>;}
export function Catalog({featured=false,sellerId}:{featured?:boolean;sellerId?:string}){
  const {search:incoming}=useLocation();
  const [search,sSearch]=useState(()=>new URLSearchParams(incoming).get('search')??''),[categoryId,sCategory]=useState(()=>new URLSearchParams(incoming).get('categoryId')??''),[sort,sSort]=useState('newest'),[page,setPage]=useState(1);
  useEffect(()=>{const q=new URLSearchParams(incoming);sSearch(q.get('search')??'');sCategory(q.get('categoryId')??'');setPage(1);},[incoming]);
  const session=useSession();
  const cats=useQuery({queryKey:['categories'],queryFn:()=>get<Category[]>('/categories'),enabled:!featured&&!sellerId});
  const path='/products'+queryString({search:sellerId?'':search.trim(),categoryId:sellerId?'':categoryId,sellerId,sort,page,limit:featured?4:12});
  const result=useQuery({queryKey:['catalog',path],queryFn:()=>api<Product[]>(path)});
  const filtered=!sellerId&&Boolean(search.trim()||categoryId),seller=result.data?.data[0]?.seller;
  return <section>{sellerId&&<Link to="/products">← Browse all products</Link>}<h1 className={featured?'section-title':undefined}>{sellerId?(seller?`${seller.name} storefront`:'Seller storefront'):featured?'Featured products':'Product catalog'}</h1>{!featured&&!sellerId&&<div className="filters"><label>Search products<input value={search} onChange={e=>{sSearch(e.target.value);setPage(1);}} placeholder="Name or SKU"/></label><label>Category<select value={categoryId} onChange={e=>{sCategory(e.target.value);setPage(1);}}><option value="">All categories</option>{cats.data?.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Sort by<select value={sort} onChange={e=>{sSort(e.target.value);setPage(1);}}><option value="newest">Newest</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select></label></div>}
  {sellerId&&seller&&<p><Link to={`/vouchers${queryString({sellerId})}`}>Browse seller vouchers</Link></p>}
  <ErrorMessage error={cats.error} retry={()=>void cats.refetch()}/><ErrorMessage error={result.error} retry={()=>void result.refetch()}/>{result.isPending&&<Loading/>}{result.data?.data.length===0&&<Empty>{filtered?<>No products match your filters. <button type="button" onClick={()=>{sSearch('');sCategory('');setPage(1);}}>Clear filters</button></>:<>No products are available right now. {session.data?.user.role==='SELLER'&&<Link to="/seller/products">Publish a product</Link>}</>}</Empty>}<div className="grid">{result.data?.data.map(item=><ProductCard key={item.id} item={item} canOrder={session.data?.user.role==='CUSTOMER'}/>)}</div>{!featured&&<Pagination meta={result.data?.meta} page={page} setPage={setPage}/>}</section>;
}
export function ProductDetails(){
  const {id}=useParams();const session=useSession();
  const row=useQuery({queryKey:['product',id],queryFn:()=>get<Product>(`/products/${id}`)});
  if(!row.data) return <>{row.isPending?<Loading/>:<ErrorMessage error={row.error} retry={()=>void row.refetch()}/>}</>;
  const p=row.data;return <><Link to="/products">← Back to catalog</Link><section className="detail"><div className="product-image"><ListingPhoto item={p}/></div><div><h1>{p.name}</h1><SoldBy seller={p.seller}/><p className="muted">SKU {p.sku}</p><p>{p.description||'No additional description.'}</p><strong>{peso(p.price)}</strong><p>{p.stock?`${p.stock} in stock`:'Out of stock'}</p>{session.data?.user.role==='CUSTOMER'?<AddToCart key={p.id} product={p} chooseQuantity/>:session.data===null&&p.stock>0&&<Link className="button primary" to="/login" state={{returnTo:`/products/${p.id}`}}>Sign in to order</Link>}</div></section></>;
}
export function AuthForm({register=false}:{register?:boolean}){
  const update=useSessionUpdate(),navigate=useNavigate();
  const {state}=useLocation(),[search,setSearch]=useSearchParams();
  const role:SignupRole=search.get('role')==='seller'?'SELLER':'CUSTOMER';
  const [showPassword,setShowPassword]=useState(false),[googlePending,setGooglePending]=useState(false);
  const [needsCode,setNeedsCode]=useState(false);
  const passwordInput=useRef<HTMLInputElement>(null);
  const signupLabel=role==='SELLER'?'Create seller account':'Create customer account';
  const action=useMutation({mutationFn:({name,email,password,mfaCode}:Record<string,string>)=>send<Session>(register?'/auth/register':'/auth/login','POST',{email:email.trim(),password,...(register?{name,role}:mfaCode?{mfaCode}:{})}),onSuccess:s=>{update(s);navigate(afterSignIn(s.user.role,state),{replace:true});},onError:error=>{
    if(error instanceof ApiError&&error.code==='INVALID_LOGIN') passwordInput.current?.focus();
    if(error instanceof ApiError&&['MFA_REQUIRED','INVALID_MFA'].includes(error.code))setNeedsCode(true);
  }});
  const error=action.error instanceof ApiError&&action.error.code==='INVALID_LOGIN'
    ?new Error('The email or store password is incorrect. If you created your account with Google, choose Continue with Google above.')
    :action.error instanceof ApiError&&(action.error.code==='NETWORK'||action.error.status>=500)
      ?new Error(`The service did not respond. Your details are still here; select ${register?signupLabel:'Sign in'} to try again.`)
      :register&&action.error instanceof ApiError&&action.error.status===409
        ?new Error('That email already has an account. Sign in with your existing password or Google account.')
        :action.error;
  return <section className="card narrow auth-card">
    <h1>{register?'Create an account':'Sign in'}</h1>
    {!register&&requestedPage(state)&&<p>Sign in with the account that has access to the page you requested.</p>}
    {register&&<p>Choose Customer or Seller, then register with Google or with your email and a password.</p>}
    {register&&<label>Account type<select value={role} disabled={action.isPending||googlePending} onChange={e=>{const next=new URLSearchParams(search);next.set('role',e.target.value==='SELLER'?'seller':'customer');setSearch(next,{replace:true});setShowPassword(false);action.reset();}}>
      <option value="CUSTOMER">Customer</option><option value="SELLER">Store owner / seller</option>
    </select></label>}
    <GoogleSignIn disabled={action.isPending} onStart={()=>{action.reset();setGooglePending(true);}} onFinish={()=>setGooglePending(false)} signupRole={register?role:undefined}/>
    <div className="store-auth">
      <h2>{register?'Register with email':'Sign in with an existing store password'}</h2>
      <form onChange={()=>{if(action.isError) action.reset();}} onSubmit={e=>{e.preventDefault();if(!googlePending&&!action.isPending){setShowPassword(false);action.mutate(fields(e));}}}>
        {register&&<label>Name<input name="name" autoComplete="name" maxLength={200} readOnly={action.isPending||googlePending} required/></label>}
        <label>Email<input name="email" type="email" autoComplete="username" maxLength={254} readOnly={action.isPending||googlePending} onChange={()=>setNeedsCode(false)} required/></label>
        <div className="auth-password">
          <label htmlFor="store-password">Store password</label>
          <div className="auth-password-row">
            <input id="store-password" ref={passwordInput} name="password" type={showPassword?'text':'password'} autoComplete={register?'new-password':'current-password'} minLength={register?10:undefined} maxLength={72} aria-describedby={register?'new-password-help':undefined} readOnly={action.isPending||googlePending} required/>
            <button type="button" aria-controls="store-password" disabled={action.isPending||googlePending} onClick={()=>setShowPassword(value=>!value)}>{showPassword?'Hide password':'Show password'}</button>
          </div>
        </div>
        {register&&<small id="new-password-help">Use at least 10 characters (up to 72 bytes).</small>}
        {!register&&needsCode&&<label>Authenticator or recovery code<input name="mfaCode" autoComplete="one-time-code" maxLength={24} readOnly={action.isPending} required autoFocus/></label>}
        <ErrorMessage error={error}/>
        {action.isPending&&<p className="muted" role="status">{register?'Creating your account…':'Checking your sign-in details…'}</p>}
        <button type="submit" disabled={action.isPending||googlePending}>{register?(action.isPending?'Creating account…':signupLabel):(action.isPending?'Signing in…':'Sign in')}</button>
      </form>
    </div>
    <p className="auth-links">{register?<Link to="/login">Already have an account? Sign in</Link>:<><Link to="/forgot-password">Forgot password?</Link><Link to="/register">Create an account</Link><Link to="/register?role=seller">Register as a seller</Link></>}</p>
  </section>;
}
export function fields(event:FormEvent<HTMLFormElement>){return Object.fromEntries(Array.from(new FormData(event.currentTarget),([k,v])=>[k,String(v)]));}
export function useCart(){return useQuery({queryKey:['cart'],queryFn:()=>get<Cart>('/cart')});}
function CartLine({line}:{line:Cart['items'][number]}){
  const change=useAction((q:number)=>send(`/cart/items/${line.id}`,'PATCH',{quantity:q}));const remove=useAction(()=>send(`/cart/items/${line.id}`,'DELETE'));
  return <article className="card cart-line"><div><Link to={`/products/${line.product.id}`}><strong>{line.product.name}</strong></Link><p><SoldBy seller={line.product.seller}/></p><p>{peso(line.product.price)} each</p></div><form key={line.quantity} onSubmit={e=>{e.preventDefault();change.mutate(Number(fields(e).quantity));}}><label>Quantity<input name="quantity" type="number" min="1" max="99" defaultValue={line.quantity} required/></label><button disabled={change.isPending||remove.isPending}>Update</button></form><strong>{peso(line.product.price*line.quantity)}</strong><button onClick={()=>remove.mutate(undefined)} disabled={change.isPending||remove.isPending}>Remove</button><ErrorMessage error={change.error??remove.error}/></article>;
}
export function CartPage(){const cart=useCart();return <><h1>Your cart</h1><ErrorMessage error={cart.error} retry={()=>void cart.refetch()}/>{cart.isPending&&<Loading/>}{cart.data?.items.length===0&&<Empty>Your cart is empty. <Link to="/products">Browse products</Link></Empty>}{cart.data?.items.map(line=><CartLine key={line.id} line={line}/>)}{!!cart.data?.items.length&&<div className="card totals"><p>Merchandise subtotal <strong>{peso(cart.data.subtotal)}</strong></p><p>Shipping estimate <strong>{peso(cart.data.shipping)}</strong></p><Link className="button primary" to="/checkout">Continue to checkout</Link></div>}</>;}
const shippingFields=[['recipient','Recipient','name'],['street','Street address','street-address'],['city','City / municipality','address-level2'],['province','Province','address-level1'],['postalCode','Postal code','postal-code'],['phone','Phone','tel']] as const;
function AddressFields({details}:{details?:Address}){return <>{shippingFields.map(([name,label,auto])=><label key={name}>{label}<input name={name} defaultValue={details?.[name]} autoComplete={auto} required maxLength={name==='phone'?20:200} type={name==='phone'?'tel':'text'} pattern={name==='postalCode'?'[0-9]{4}':undefined}/></label>)}</>;}
type CheckoutDetails={address:Address;method:'COD';couponCode?:string};
export function Checkout(){
  const session=useSession(),cart=useCart(),navigate=useNavigate();const storageKey=`erd:checkout:${session.data?.user.id??''}`;
  const [params]=useSearchParams(),voucher=params.get('voucher')??'';
  const [selected,setSelected]=useState('');
  const [review,setReview]=useState<{details:CheckoutDetails;quote:Quote}|null>(null);
  const saved=useQuery({queryKey:['addresses'],queryFn:()=>get<SavedAddress[]>('/addresses')});
  const quote=useMutation({mutationFn:(details:CheckoutDetails)=>send<Quote>('/checkout/quote','POST',details),onSuccess:(quote,details)=>setReview({details,quote})});
  const action=useAction((data:CheckoutDetails&{quoteToken:string})=>{
    // Persist only the random key. Retrying with the same reviewed quote recovers a committed order.
    const key=sessionStorage.getItem(storageKey)??crypto.randomUUID();sessionStorage.setItem(storageKey,key);
    return send<Order>('/checkout','POST',data,key).then(order=>{sessionStorage.removeItem(storageKey);navigate(`/orders/${order.id}`,{replace:true,state:{placed:true}});}).catch(error=>{if(error instanceof ApiError&&error.status===409)sessionStorage.removeItem(storageKey);throw error;});
  });
  if(cart.isPending) return <Loading/>;
  if(cart.error) return <ErrorMessage error={cart.error} retry={()=>void cart.refetch()}/>;
  if(!cart.data?.items.length&&!review) return <Empty>Your cart is empty. <Link to="/orders">Check order history</Link> or <Link to="/products">browse products</Link>.</Empty>;
  const busy=quote.isPending||action.isPending;
  function reviewTotal(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy) return;
    const {couponCode,...address}=fields(event);
    setReview(null);
    action.reset();
    quote.mutate({address:address as Address,method:'COD',couponCode:couponCode.trim()||undefined});
  }
  return <><h1>Checkout</h1><div className="detail"><form className="card" onChange={()=>{setReview(null);quote.reset();action.reset();}} onSubmit={reviewTotal}><h2>Shipping address</h2>
  <fieldset disabled={busy}><legend>Checkout details</legend>{!!saved.data?.length&&<label>Use a saved address<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Enter another address</option>{saved.data.map(a=><option value={a.id} key={a.id}>{a.details.recipient} — {a.details.street}</option>)}</select></label>}<AddressFields key={selected} details={saved.data?.find(a=>a.id===selected)?.details}/>
  <label>Discount code (optional)<input name="couponCode" maxLength={40} defaultValue={voucher.slice(0,40)}/></label><small>One discount code per order. <Link to="/vouchers">Browse vouchers</Link></small><p><strong>Payment:</strong> Cash on delivery. Pay the total in cash when your order arrives.</p></fieldset>
  <ErrorMessage error={quote.error}/><button className="primary" disabled={busy}>{quote.isPending?'Checking total…':'Review total'}</button></form>
  <aside className="card totals"><h2>{review?'Review your order':'Order estimate'}</h2><h3>Items in this order</h3><ul>{cart.data?.items.map(item=><li key={item.id}>{item.product.name} × {item.quantity}<br/><small><SoldBy seller={item.product.seller}/></small></li>)}</ul><Link to="/cart">Edit cart</Link><p>Merchandise <strong>{peso(review?.quote.subtotal??cart.data?.subtotal??0)}</strong></p><p>Shipping <strong>{peso(review?.quote.shipping??cart.data?.shipping??0)}</strong></p>{review?<><p>Discount{review.details.couponCode?` (${review.details.couponCode.toUpperCase()})`:''} <strong>−{peso(review.quote.discount)}</strong></p><p>Tax <strong>{peso(review.quote.tax)}</strong></p><p>Total <strong>{peso(review.quote.total)}</strong></p></>:<small>Enter your address and select <strong>Review total</strong> to enable Place order.</small>}<button className="primary" disabled={!review||busy||action.error instanceof ApiError&&action.error.status===409} onClick={()=>{if(review)action.mutate({...review.details,quoteToken:review.quote.quoteToken});}}>{action.isPending?'Placing order…':'Place order'}</button><ErrorMessage error={action.error}/>{action.error&&<small>Review the total again if it changed. If the connection dropped, retry or check <Link to="/orders">order history</Link>.</small>}</aside></div></>;
}
export function Orders(){const [page,setPage]=useState(1),[status,setStatus]=useState('');const path='/orders'+queryString({page,status});const orders=useQuery({queryKey:['orders',path],queryFn:()=>api<Order[]>(path)});
  return <><h1>Order history</h1><label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></label><ErrorMessage error={orders.error} retry={()=>void orders.refetch()}/>{orders.isPending&&<Loading/>}{orders.data?.data.length===0&&<Empty>No orders found.</Empty>}{orders.data?.data.map(o=><article className="card order-list" key={o.id}><Link to={`/orders/${o.id}`}>Order {o.id.slice(0,8)}</Link><span>{localDate(o.createdAt)}</span><span className="badge">{o.status}</span><strong>{peso(o.total)}</strong></article>)}<Pagination meta={orders.data?.meta} page={page} setPage={setPage}/></>;
}
export function OrderDetails(){const {id}=useParams();const [cancel,setCancel]=useState(false);const [returning,setReturning]=useState<Order['items'][number]|null>(null);const order=useQuery({queryKey:['orders',id],queryFn:()=>get<Order>(`/orders/${id}`)});
  const invoice=useQuery({queryKey:['sales-invoice',false,id],queryFn:()=>get<{number:string}|null>(`/orders/${id}/invoice`),enabled:!!order.data?.payments.some(p=>p.method==='COD'&&p.paidAt)});
  const action=useAction(({path,body}:{path:string;body?:unknown})=>send(`/orders/${id}/${path}`,'POST',body));
  if(!order.data) return order.isPending?<Loading/>:<ErrorMessage error={order.error} retry={()=>void order.refetch()}/>;
  const o=order.data,p=o.payments[0],unpaid=p&&!p.paidAt&&o.status!=='CANCELLED';
  return <><div className="actions no-print"><Link to="/orders">← Order history</Link><button onClick={()=>window.print()}>Print receipt</button></div><article className="card receipt"><p className="eyebrow">Order receipt · Not a tax invoice</p><h1>Order {o.id.slice(0,8)}</h1><p>{localDate(o.createdAt)} · <span className="badge">{o.status}</span></p><p>Ship to {o.address.recipient}, {o.address.street}, {o.address.city}, {o.address.province} {o.address.postalCode}</p><div className="table-scroll"><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Discount</th><th>Amount</th></tr></thead><tbody>{o.items.map(i=><tr key={i.id}><td>{i.name}</td><td>{i.quantity}</td><td>{peso(i.unitPrice)}</td><td>{peso(i.discount)}</td><td>{peso(i.unitPrice*i.quantity-i.discount)}</td></tr>)}</tbody></table></div><div className="totals"><p>Subtotal <strong>{peso(o.subtotal)}</strong></p><p>Discount <strong>−{peso(o.discount)}</strong></p><p>Shipping <strong>{peso(o.shipping)}</strong></p><p>Tax <strong>{peso(o.tax)}</strong></p><p>Order total <strong>{peso(o.total)}</strong></p></div>{p&&<><p>{displayMethod(p.method)} · {p.status}</p>{p.refunds.map(r=><p key={r.id}>Refund: {peso(r.amount)} · {localDate(r.refundedAt)}</p>)}</>}</article>
    <div className="actions no-print">{invoice.data&&<Link className="button" to={`/orders/${o.id}/invoice`}>View invoice {invoice.data.number}</Link>}
    {(['PENDING','CONFIRMED'] as Status[]).includes(o.status)&&!p?.paidAt&&!(p?.method==='CARD_ONLINE'&&p.attempt&&p.status==='UNPAID')&&<button onClick={()=>{action.reset();setCancel(true);}}>Cancel order</button>}</div>
    {!cancel&&!returning&&<ErrorMessage error={action.error}/>}
    {o.carrier&&o.trackingNumber&&<section className="card"><h2>Shipment tracking</h2><p>{o.carrier} · {o.trackingNumber}</p></section>}
    {o.deliveryIssue&&<p role="status">Delivery: {o.deliveryIssue==='RETURNED'?'Returned to sender':o.deliveryIssue==='RETURNING'?'Returning to sender':o.deliveryIssue==='REFUSED'?'Delivery refused':'Delivery unsuccessful'}.</p>}
    {unpaid&&o.reservationExpiresAt&&<p className="muted">Stock reserved until {new Date(o.reservationExpiresAt).toLocaleString('en-PH',{timeZone:'Asia/Manila'})} (Manila time).</p>}
    {o.status==='DELIVERED'&&p?.paidAt&&<section className="card no-print"><h2>Returns</h2>{o.items.map(i=><div key={i.id}><p><strong>{i.name}</strong></p>{i.returnRequests.map(r=><p key={r.id}>{r.quantity} unit(s) · {r.status}{r.decisionNote&&` — ${r.decisionNote}`}</p>)}{i.returnRequests.filter(r=>r.status!=='REJECTED').reduce((n,r)=>n+r.quantity,0)<i.quantity&&<button onClick={()=>{action.reset();setReturning(i);}}>Request return for {i.name}</button>}</div>)}</section>}
    {returning&&<Dialog title={`Request return for ${returning.name}`} close={()=>setReturning(null)}><form onSubmit={e=>{e.preventDefault();const f=fields(e);action.mutate({path:'returns',body:{orderItemId:returning.id,quantity:Number(f.quantity),reason:f.reason}},{onSuccess:()=>setReturning(null)});}}><label>Quantity<input required type="number" name="quantity" min="1" max={returning.quantity} defaultValue="1"/></label><label>Reason<textarea name="reason" maxLength={200} required/></label><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending}>Submit return request</button></form></Dialog>}
    {cancel&&<Confirm title="Cancel this order?" pending={action.isPending} error={action.error} close={()=>setCancel(false)} confirm={()=>action.mutate({path:'cancel'},{onSuccess:()=>setCancel(false)})}>Reserved stock will be released.</Confirm>}</>;
}
export function OrderConfirmation(){const location=useLocation();return <>{location.state?.placed===true&&<p className="card no-print" role="status"><strong>Order placed.</strong> The confirmed totals are on your receipt.</p>}<OrderDetails/></>;}
function AddressBook(){
  const list=useQuery({queryKey:['addresses'],queryFn:()=>get<SavedAddress[]>('/addresses')});
  const [editing,setEditing]=useState<SavedAddress|true|null>(null),[removing,setRemoving]=useState<SavedAddress|null>(null);
  const save=useAction((details:Address)=>editing&&editing!==true?send(`/addresses/${editing.id}`,'PATCH',details):send('/addresses','POST',details));
  const remove=useAction((id:string)=>send(`/addresses/${id}`,'DELETE'));
  return <section className="card narrow"><h2>Saved addresses</h2><ErrorMessage error={list.error} retry={()=>void list.refetch()}/>{list.isPending&&<Loading/>}{list.data?.length===0&&<p>No saved addresses yet.</p>}{list.data?.map(a=><div key={a.id}><p>{a.details.recipient} · {a.details.street}, {a.details.city}</p><div className="actions"><button onClick={()=>{save.reset();setEditing(a);}}>Edit address</button><button onClick={()=>{remove.reset();setRemoving(a);}}>Remove address</button></div></div>)}<button onClick={()=>{save.reset();setEditing(true);}}>Add address</button>
    {editing&&<Dialog title={editing===true?'Add address':'Edit address'} close={()=>setEditing(null)}><form onSubmit={e=>{e.preventDefault();save.mutate(fields(e) as Address,{onSuccess:()=>setEditing(null)});}}><AddressFields details={editing===true?undefined:editing.details}/><ErrorMessage error={save.error}/><button className="primary" disabled={save.isPending}>Save address</button></form></Dialog>}
    {removing&&<Confirm title="Remove this address?" close={()=>setRemoving(null)} pending={remove.isPending} error={remove.error} confirm={()=>remove.mutate(removing.id,{onSuccess:()=>setRemoving(null)})}>This does not change shipping details on past orders.</Confirm>}</section>;
}
function OrderAlertPreferences(){
  const settings=useQuery({queryKey:['order-alerts'],queryFn:()=>get<{orderSmsOptIn:boolean;emailAvailable:boolean;smsAvailable:boolean}>('/auth/order-alerts')});
  const save=useAction((orderSmsOptIn:boolean)=>send('/auth/order-alerts','PATCH',{orderSmsOptIn}));
  return <section className="card narrow"><h2>Order updates</h2><p><Link to="/notifications">Open in-app notifications</Link></p><ErrorMessage error={settings.error??save.error}/>{settings.data&&<><p>{settings.data.emailAvailable?'Order emails are sent to your account email.':'The store hasn’t enabled order emails yet.'}</p>{settings.data.smsAvailable||settings.data.orderSmsOptIn?<label className="check"><input type="checkbox" checked={settings.data.orderSmsOptIn} disabled={save.isPending} onChange={e=>save.mutate(e.target.checked)}/>Send me SMS order updates</label>:null}{!settings.data.smsAvailable&&<p>SMS delivery is currently unavailable.</p>}</>}</section>;
}
export function AdminMfaSettings({standalone=false}:{standalone?:boolean}){
  const update=useSessionUpdate(),navigate=useNavigate();
  const status=useQuery({queryKey:['admin-mfa'],queryFn:()=>get<{enabled:boolean;canEnroll:boolean;required:boolean;recoveryCodesRemaining:number}>('/auth/mfa')});
  const setup=useMutation({mutationFn:(currentPassword:string)=>send<{secret:string;ticket:string}>('/auth/mfa/setup','POST',{currentPassword})});
  const confirm=useMutation({mutationFn:(code:string)=>send<{recoveryCodes:string[]}>('/auth/mfa/confirm','POST',{ticket:setup.data?.ticket,code})});
  const ready=status.data;
  return <section className="card narrow">{standalone?<><Link to="/profile">Back to profile</Link><h1>Two-step verification</h1></>:<h2>Two-step verification</h2>}<ErrorMessage error={status.error??setup.error??confirm.error}/>
    {status.isPending&&<Loading/>}
    {confirm.data?<><p role="status">Two-step verification is on. Save these one-time recovery codes somewhere secure. They are shown only once.</p><ul>{confirm.data.recoveryCodes.map(code=><li key={code}><code>{code}</code></li>)}</ul><button type="button" onClick={()=>{update(null);navigate('/login',{replace:true});}}>I saved my codes. Sign in again</button></>:
    ready?.enabled?<p>Enabled. Sign in with your store password and an authenticator or recovery code. {ready.recoveryCodesRemaining} recovery codes remaining.</p>:
    setup.data?<form onSubmit={e=>{e.preventDefault();confirm.mutate(fields(e).code);}}><p>In your authenticator app, add a time-based account using this setup key:</p><p><code>{setup.data.secret}</code></p><label>Six-digit code<input name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required/></label><button className="primary" disabled={confirm.isPending}>Enable two-step verification</button><button type="button" disabled={confirm.isPending} onClick={()=>{confirm.reset();setup.reset();}}>Start over</button></form>:
    ready?.canEnroll?<form onSubmit={e=>{e.preventDefault();setup.mutate(fields(e).currentPassword);}}><p>{ready.required?'Required to use Operations.':'Protect your staff account with an authenticator app.'}</p><label>Store password for setup<input name="currentPassword" type="password" autoComplete="current-password" required/></label><button disabled={setup.isPending}>Start setup</button></form>:
    ready&&<p>A store password is required to set up two-step verification. Contact your store administrator.</p>}
  </section>;
}
export function Profile(){const session=useSession(),update=useSessionUpdate(),navigate=useNavigate();const action=useMutation({mutationFn:(body:Record<string,string>)=>send('/auth/password','PATCH',body),onSuccess:()=>{update(null);navigate('/login',{replace:true});}});
  const role=session.data?.user.role;
  return <><section className="card narrow"><h1>Profile</h1><p><strong>{session.data?.user.name}</strong><br/>{session.data?.user.email}</p><GoogleSignIn link/><h2>Change password</h2><p>Changing your password signs you out of all sessions.</p><form onSubmit={e=>{e.preventDefault();action.mutate(fields(e));}}><label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required/></label><label>New password<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required/></label><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending}>Change password</button></form></section>{(role==='STAFF'||isAdminRole(role))&&<AdminMfaSettings/>}{role==='CUSTOMER'&&<><OrderAlertPreferences/><AddressBook/></>}</>;
}

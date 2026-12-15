import {lazy,Suspense,type ComponentType,type ReactNode} from 'react';
import {Link,NavLink,Navigate,Outlet,Route,Routes,useLocation,useNavigate} from 'react-router-dom';
import {useMutation} from '@tanstack/react-query';
import {ApiError,homeForRole,isAdminRole,send,type Role} from './api/erd';
import {afterSignIn,requestedPage,roleLabels} from './auth-navigation';
import {useSession,useSessionUpdate} from './hooks/erd';
import {ErrorMessage,Loading} from './components/erd-ui';
import {Home,Catalog,ProductDetails,SellerShop,AuthForm,CartPage,Checkout,Orders,OrderConfirmation as OrderDetails,Profile,AdminMfaSettings} from './pages/store';
import {ForgotPassword,ResetPassword} from './pages/recovery';
import {Notifications} from './pages/notifications';
import {ShopLayout,type SideLink} from './components/commerce-layout';
import './erd.css';
import './product-photos.css';
import './notifications.css';
const page=<P extends object>(load:()=>Promise<ComponentType<P>>)=>lazy(async()=>({default:await load()}));
const Discover=lazy(()=>import('./pages/discover'));
const Vouchers=page(()=>import('./pages/vouchers').then(m=>m.Vouchers)),SellerVouchers=page(()=>import('./pages/vouchers').then(m=>m.SellerVouchers));
const admin=()=>import('./pages/admin'),reporting=()=>import('./pages/reporting'),business=()=>import('./pages/business'),seller=()=>import('./pages/seller');
const Resource=page(()=>admin().then(m=>m.Resource)),Inventory=page(()=>admin().then(m=>m.Inventory)),Users=page(()=>admin().then(m=>m.Users)),Audit=page(()=>admin().then(m=>m.Audit)),AdminOrders=page(()=>admin().then(m=>m.AdminOrders)),StaffHome=page(()=>admin().then(m=>m.StaffHome));
const ProfitLoss=page(()=>reporting().then(m=>m.ProfitLoss)),Reports=page(()=>reporting().then(m=>m.Reports));
const BusinessSettings=page(()=>business().then(m=>m.BusinessSettings)),Customers=page(()=>business().then(m=>m.Customers)),Refunds=page(()=>business().then(m=>m.Refunds)),Sales=page(()=>business().then(m=>m.Sales)),Transactions=page(()=>business().then(m=>m.Transactions));
const SellerHome=page(()=>seller().then(m=>m.SellerHome)),SellerSales=page(()=>seller().then(m=>m.SellerSales)),SellerOrders=page(()=>seller().then(m=>m.SellerOrders));
const SellerShipping=page(()=>seller().then(m=>m.SellerShipping));
const dashboards=()=>import('./pages/shop-dashboard');
const AdminDashboard=page(()=>dashboards().then(m=>m.AdminDashboard)),CustomerDashboard=page(()=>dashboards().then(m=>m.CustomerDashboard)),SavedProducts=page(()=>dashboards().then(m=>m.SavedProducts));
const TrackOrder=page(()=>dashboards().then(m=>m.TrackOrder)),CustomerSpending=page(()=>dashboards().then(m=>m.CustomerSpending));
const operations=()=>import('./pages/operations');
const ShipmentTracking=page(()=>operations().then(m=>m.ShipmentTracking)),OrderCosts=page(()=>operations().then(m=>m.OrderCosts)),CodRemittances=page(()=>operations().then(m=>m.CodRemittances)),SellerSettlements=page(()=>operations().then(m=>m.SellerSettlements)),SettlementLedger=page(()=>operations().then(m=>m.SettlementLedger));
const CodCoverage=page(()=>operations().then(m=>m.CodCoverage));
const OperationsHealth=page(()=>operations().then(m=>m.OperationsHealth));
const invoices=()=>import('./pages/invoices');
const InvoiceRegister=page(()=>invoices().then(m=>m.InvoiceRegister)),InvoiceDocument=page(()=>invoices().then(m=>m.InvoiceDocument));
const verifications=()=>import('./pages/verifications');
const VerificationList=page(()=>verifications().then(m=>m.VerificationList)),VerificationThread=page(()=>verifications().then(m=>m.VerificationThread));
function Shell(){const session=useSession(),update=useSessionUpdate(),navigate=useNavigate();const role=session.data?.user.role;
  const logout=useMutation({mutationFn:()=>send('/auth/logout','POST'),onSuccess:()=>{update(null);navigate('/login',{replace:true});}});
  if(session.data){const user=session.data.user;return <ShopLayout user={user} title={role==='SELLER'?'Seller Center':role==='CUSTOMER'?'E-Commerce Platform':'E-Commerce Revenue System'} links={role==='CUSTOMER'?customerNav:role==='SELLER'?sellerNav:adminNav.filter(a=>isAdminRole(role)||!['/admin/users','/admin/reports','/admin/settings','/admin/profit-loss'].includes(a.to))} extra={role!=='SELLER'&&role!=='CUSTOMER'&&<details><summary>More operations</summary>{nav.filter(group=>!group.admin||isAdminRole(role)).flatMap(group=>group.links).filter(([path])=>!adminNav.some(a=>a.to===(path?`/admin/${path}`:'/admin'))).map(([path,label])=><Link key={path} to={`/admin/${path}`}>{label}</Link>)}</details>} logout={()=>logout.mutate()} pending={logout.isPending}><a className="skip" href="#main">Skip to content</a><ErrorMessage error={logout.error}/><Outlet/></ShopLayout>;}
  return <div className="se-public"><a className="skip" href="#main">Skip to content</a><header className="topbar"><div className="wrap top-inner"><Link className="brand" to="/"><span aria-hidden="true">SE</span> ShopEase</Link><nav aria-label="Main navigation"><NavLink to="/products">Products</NavLink><NavLink to="/discover">Discover</NavLink><NavLink to="/vouchers">Vouchers</NavLink>{!session.isPending&&<NavLink to="/login">Sign in</NavLink>}</nav></div></header><main className="wrap" id="main"><Outlet/></main><footer className="wrap footer">ShopEase · Philippine peso · Asia/Manila</footer></div>;
}
function SignedOutPage({children}:{children:ReactNode}){
  const session=useSession(),{state,pathname,search}=useLocation(),update=useSessionUpdate();
  const logout=useMutation({mutationFn:()=>send('/auth/logout','POST'),onSuccess:()=>update(null)});
  if(session.isPending) return <Loading/>;
  if(pathname==='/register'&&new URLSearchParams(search).get('role')==='seller'&&session.data&&session.data.user.role!=='SELLER'){
    const {user}=session.data;
    return <section className="card narrow access-notice"><h1>Register as a seller</h1><p>You’re signed in as <strong>{user.email}</strong> ({roleLabels[user.role]}). To open Seller Center, sign in with a seller account.</p><p>To create a separate seller account, switch accounts and use a different email or Google account. To change the role of this account, contact a store administrator.</p><ErrorMessage error={logout.error}/><div className="actions"><button type="button" className="primary" disabled={logout.isPending} onClick={()=>logout.mutate()}>{logout.isPending?'Signing out…':'Switch account'}</button><Link to={homeForRole(user.role)}>Back to your dashboard</Link></div></section>;
  }
  return session.data?<Navigate to={afterSignIn(session.data.user.role,state)} replace/>:<>{children}</>;
}
function Gate({roles,children}:{roles?:Role[];children?:ReactNode}){
  const session=useSession(),location=useLocation();
  const returnTo=location.pathname+location.search+location.hash;
  if(session.isPending) return <Loading/>;if(session.error)return <ErrorMessage error={session.error} retry={()=>void session.refetch()}/>;
  if(!session.data) return <Navigate to="/login" state={{returnTo}} replace/>;
  if(roles&&!roles.includes(session.data.user.role)&&!(session.data.user.role==='SUPER_ADMIN'&&roles.includes('ADMIN'))) return <Navigate to="/forbidden" state={{returnTo,roles}} replace/>;
  return <>{children??<Outlet/>}</>;
}
const nav=[
  {label:'Overview',links:[['','Dashboard']]},
  {label:'Commerce management',links:[['sales','Sales'],['orders','Orders'],['tracking','Shipment tracking'],['products','Products'],['categories','Categories'],['inventory','Inventory'],['customers','Customers']]},
  {label:'Financial management',links:[['expenses','Expenses']]},
  {label:'Financial reports',admin:true,links:[['transactions','Transactions'],['profit-loss','Profit & Loss'],['order-costs','Unverified costs'],['refunds','Refunds'],['cod-remittances','COD remittances'],['settlements','Seller settlements'],['sales-invoices','Sales invoices'],['reports','Reports'],['coupons','Coupons']]},
  {label:'System management',admin:true,links:[['users','Users'],['verifications','Business verification'],['health','Operations health'],['audit','Audit log'],['cod-coverage','COD coverage'],['settings','Settings']]}
];
const adminNav:SideLink[]=[{to:'/admin',label:'Dashboard',icon:'home',end:true},{to:'/admin/products',label:'Products',icon:'box'},{to:'/admin/orders',label:'Orders',icon:'orders'},{to:'/admin/customers',label:'Customers',icon:'users'},{to:'/admin/users',label:'Users',icon:'user'},{to:'/admin/profit-loss',label:'Revenue',icon:'chart'},{to:'/admin/reports',label:'Reports',icon:'report'},{to:'/admin/settings',label:'Settings',icon:'settings'}];
const customerNav:SideLink[]=[{to:'/dashboard',label:'Home',icon:'home',end:true},{to:'/products',label:'Shop',icon:'tag'},{to:'/discover',label:'Discover',icon:'bag'},{to:'/vouchers',label:'Vouchers',icon:'tag'},{to:'/cart',label:'Cart',icon:'cart'},{to:'/orders',label:'My Orders',icon:'box'},{to:'/track-order',label:'Track Order',icon:'pin'},{to:'/spending',label:'Spending Analytics',icon:'chart'},{to:'/saved',label:'Saved Products',icon:'heart'},{to:'/profile',label:'My Account',icon:'user'}];
const sellerNav:SideLink[]=[{to:'/seller',label:'Dashboard',icon:'home',end:true},{to:'/seller/orders',label:'Orders',icon:'orders'},{to:'/seller/products',label:'My products',icon:'box'},{to:'/seller/vouchers',label:'My vouchers',icon:'tag'},{to:'/seller/shipping',label:'Shipping settings',icon:'settings'},{to:'/seller/inventory',label:'Inventory',icon:'layers'},{to:'/seller/sales',label:'Revenue & Reports',icon:'chart'},{to:'/seller/settlement',label:'Settlement',icon:'coins'},{to:'/seller/verifications',label:'Business verification',icon:'report'},{to:'/profile',label:'Profile',icon:'user'}];
function Dashboard(){return isAdminRole(useSession().data?.user.role)?<AdminDashboard/>:<StaffHome/>;}
function AccessDenied(){
  const session=useSession(),update=useSessionUpdate(),navigate=useNavigate(),{state}=useLocation();
  const returnTo=requestedPage(state),user=session.data?.user;
  const allowed:Role[]=Array.isArray(state?.roles)?(Object.keys(roleLabels) as Role[]).filter(r=>state.roles.includes(r)):[];
  if(allowed.includes('ADMIN')&&!allowed.includes('SUPER_ADMIN'))allowed.push('SUPER_ADMIN');
  const required=allowed.map(r=>roleLabels[r]).join(', ').replace(/, ([^,]+)$/,' or $1');
  const switchAccount=useMutation({mutationFn:async()=>{try{await send('/auth/logout','POST');}catch(error){if(!(error instanceof ApiError&&error.status===401))throw error;}},onSuccess:()=>{update(null);navigate('/login',{state:{returnTo},replace:true});}});
  return <section className="card narrow access-notice" aria-labelledby="access-title"><h1 id="access-title">Access forbidden</h1>
    {required?<p>This page requires a <strong>{required}</strong> account.</p>:<p>Your account does not have permission to open this page.</p>}
    {user&&<p>Signed in as <strong>{user.email}</strong> ({roleLabels[user.role]}).</p>}
    <ErrorMessage error={switchAccount.error}/>
    <div className="actions">{user?<><Link className="button primary" to={homeForRole(user.role)}>{user.role==='CUSTOMER'?'Back to products':user.role==='SELLER'?'Back to Seller Center':'Back to Operations'}</Link><button type="button" disabled={switchAccount.isPending} onClick={()=>switchAccount.mutate()}>{switchAccount.isPending?'Signing out…':'Switch account'}</button></>:<><Link className="button primary" to="/login" state={{returnTo}}>Sign in</Link><Link to="/products">Browse products</Link></>}</div>
  </section>;
}
function NotFound(){return <section className="card narrow"><h1>Page not found</h1><p>The address you entered does not match a page.</p><Link to="/">Return to storefront</Link></section>;}
export function AppRoutes(){return <Suspense fallback={<Loading/>}><Routes><Route element={<Shell/>}>
  <Route path="discover" element={<Discover/>}/><Route path="shops/:sellerId" element={<SellerShop/>}/><Route path="vouchers" element={<Vouchers/>}/>
  <Route path="forgot-password" element={<ForgotPassword/>}/><Route path="reset-password" element={<ResetPassword/>}/>
  <Route path="notifications" element={<Gate><Notifications/></Gate>}/>
  <Route path="profile/two-step-verification" element={<Gate roles={['STAFF','ADMIN']}><AdminMfaSettings standalone/></Gate>}/>
  <Route path="orders/:id/invoice" element={<Gate roles={['CUSTOMER']}><InvoiceDocument/></Gate>}/>
  <Route element={<Gate roles={['CUSTOMER']}/>}><Route path="dashboard" element={<CustomerDashboard/>}/><Route path="saved" element={<SavedProducts/>}/><Route path="track-order" element={<TrackOrder/>}/><Route path="spending" element={<CustomerSpending/>}/></Route>
  <Route index element={<SignedOutPage><Home/></SignedOutPage>}/><Route path="products" element={<Catalog/>}/><Route path="products/:id" element={<ProductDetails/>}/><Route path="login" element={<SignedOutPage><AuthForm key="sign-in"/></SignedOutPage>}/><Route path="register" element={<SignedOutPage><AuthForm key="register" register/></SignedOutPage>}/><Route element={<Gate roles={['CUSTOMER']}/> }><Route path="cart" element={<CartPage/>}/><Route path="checkout" element={<Checkout/>}/><Route path="orders" element={<Orders/>}/><Route path="orders/:id" element={<OrderDetails/>}/></Route><Route path="profile" element={<Gate><Profile/></Gate>}/>
  <Route element={<Gate roles={['SELLER']}/>}><Route path="seller"><Route index element={<SellerHome/>}/><Route path="orders" element={<SellerOrders/>}/><Route path="products" element={<Resource key="seller-products" kind="products"/>}/><Route path="vouchers" element={<SellerVouchers/>}/><Route path="shipping" element={<SellerShipping/>}/><Route path="inventory" element={<Inventory/>}/><Route path="sales" element={<SellerSales/>}/><Route path="settlement" element={<SettlementLedger/>}/><Route path="verifications" element={<VerificationList key="seller-verifications"/>}/><Route path="verifications/:id" element={<VerificationThread key="seller-verification"/>}/></Route></Route>
  <Route element={<Gate roles={['STAFF','ADMIN']}/> }><Route path="admin">
    <Route element={<Gate roles={['ADMIN']}/>}><Route path="sales-invoices" element={<InvoiceRegister/>}/><Route path="sales-invoices/:id" element={<InvoiceDocument admin/>}/><Route path="verifications" element={<VerificationList key="admin-verifications" admin/>}/><Route path="verifications/:id" element={<VerificationThread key="admin-verification" admin/>}/><Route path="health" element={<OperationsHealth/>}/></Route>
    <Route path="tracking" element={<ShipmentTracking/>}/><Route element={<Gate roles={['ADMIN']}/>}><Route path="order-costs" element={<OrderCosts/>}/><Route path="cod-remittances" element={<CodRemittances/>}/><Route path="settlements" element={<SellerSettlements/>}/><Route path="cod-coverage" element={<CodCoverage/>}/></Route>
    <Route index element={<Dashboard/>}/><Route path="products" element={<Resource key="p" kind="products"/>}/><Route path="categories" element={<Resource key="c" kind="categories"/>}/><Route path="orders" element={<AdminOrders/>}/><Route path="inventory" element={<Inventory/>}/><Route path="sales" element={<Sales/>}/><Route path="customers" element={<Customers/>}/><Route path="expenses" element={<Resource key="e" kind="expenses"/>}/>
    <Route element={<Gate roles={['ADMIN']}/> }><Route path="users" element={<Users/>}/><Route path="reports" element={<Reports/>}/><Route path="coupons" element={<Resource key="k" kind="coupons"/>}/><Route path="audit" element={<Audit/>}/><Route path="transactions" element={<Transactions/>}/><Route path="settings" element={<BusinessSettings/>}/><Route path="profit-loss" element={<ProfitLoss/>}/><Route path="refunds" element={<Refunds/>}/></Route>
  </Route></Route><Route path="forbidden" element={<AccessDenied/>}/><Route path="*" element={<NotFound/>}/></Route></Routes></Suspense>;}

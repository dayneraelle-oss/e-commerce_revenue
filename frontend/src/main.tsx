import {lazy,StrictMode,Suspense,useEffect,useState,type ComponentType,type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Link,NavLink,Navigate,Outlet,Route,Routes,useNavigate} from 'react-router-dom';
import {QueryClient,QueryClientProvider,useMutation} from '@tanstack/react-query';
import {isAdminRole,send,type Role} from './api/erd';
import {useSession,useSessionUpdate} from './hooks/erd';
import {ErrorMessage,Loading} from './components/erd-ui';
import {Home,Catalog,ProductDetails,AuthForm,CartPage,Checkout,Orders,OrderConfirmation as OrderDetails,Profile} from './pages/store';
import {ForgotPassword,ResetPassword} from './pages/recovery';
import {Notifications,NotificationsTab} from './pages/notifications';
import './erd.css';
import './product-photos.css';
import './notifications.css';
const page=<P extends object>(load:()=>Promise<ComponentType<P>>)=>lazy(async()=>({default:await load()}));
const admin=()=>import('./pages/admin'),reporting=()=>import('./pages/reporting'),business=()=>import('./pages/business'),seller=()=>import('./pages/seller');
const Resource=page(()=>admin().then(m=>m.Resource)),Inventory=page(()=>admin().then(m=>m.Inventory)),Users=page(()=>admin().then(m=>m.Users)),Audit=page(()=>admin().then(m=>m.Audit)),AdminOrders=page(()=>admin().then(m=>m.AdminOrders)),StaffHome=page(()=>admin().then(m=>m.StaffHome));
const ProfitLoss=page(()=>reporting().then(m=>m.ProfitLoss)),Reports=page(()=>reporting().then(m=>m.Reports));
const BusinessSettings=page(()=>business().then(m=>m.BusinessSettings)),Customers=page(()=>business().then(m=>m.Customers)),Refunds=page(()=>business().then(m=>m.Refunds)),Sales=page(()=>business().then(m=>m.Sales)),Transactions=page(()=>business().then(m=>m.Transactions));
const SellerHome=page(()=>seller().then(m=>m.SellerHome)),SellerLayout=page(()=>seller().then(m=>m.SellerLayout)),SellerSales=page(()=>seller().then(m=>m.SellerSales));
const operations=()=>import('./pages/operations');
const ShipmentTracking=page(()=>operations().then(m=>m.ShipmentTracking)),OrderCosts=page(()=>operations().then(m=>m.OrderCosts)),CodRemittances=page(()=>operations().then(m=>m.CodRemittances)),SellerSettlements=page(()=>operations().then(m=>m.SellerSettlements)),SettlementLedger=page(()=>operations().then(m=>m.SettlementLedger));
const CodCoverage=page(()=>operations().then(m=>m.CodCoverage));
function Shell(){const session=useSession(),update=useSessionUpdate(),navigate=useNavigate();const role=session.data?.user.role;
  const logout=useMutation({mutationFn:()=>send('/auth/logout','POST'),onSuccess:()=>{update(null);navigate('/');}});
  return <><a className="skip" href="#main">Skip to content</a><header className="topbar"><div className="wrap top-inner"><Link className="brand" to="/"><span aria-hidden="true">ER</span> Revenue Store</Link><nav aria-label="Main navigation"><NavLink to="/products">Products</NavLink>{role==='CUSTOMER'&&<><NavLink to="/cart">Cart</NavLink><NavLink to="/orders">Orders</NavLink></>}{role==='SELLER'&&<NavLink to="/seller">Seller center</NavLink>}{(isAdminRole(role)||role==='STAFF')&&<NavLink to="/admin">Operations</NavLink>}{session.data&&(role==='CUSTOMER'||role==='SELLER')&&<NotificationsTab userId={session.data.user.id}/>} {role?<><NavLink to="/profile">Profile</NavLink><button type="button" disabled={logout.isPending} onClick={()=>logout.mutate()}>Sign out</button></>:!session.isPending&&<NavLink to="/login">Sign in</NavLink>}</nav></div></header><main className="wrap" id="main"><ErrorMessage error={logout.error}/><Outlet/></main><footer className="wrap footer">ERD · Philippine peso · Asia/Manila</footer></>;
}
function Gate({roles,children}:{roles?:Role[];children?:ReactNode}){
  const session=useSession();if(session.isPending) return <Loading/>;if(session.error)return <ErrorMessage error={session.error} retry={()=>void session.refetch()}/>;
  if(!session.data) return <Navigate to="/login" replace/>;
  if(roles&&!roles.includes(session.data.user.role)&&!(session.data.user.role==='SUPER_ADMIN'&&roles.includes('ADMIN'))) return <Navigate to="/forbidden" replace/>;
  return <>{children??<Outlet/>}</>;
}
const nav=[
  {label:'Overview',links:[['','Dashboard']]},
  {label:'Commerce management',links:[['sales','Sales'],['orders','Orders'],['tracking','Shipment tracking'],['products','Products'],['categories','Categories'],['inventory','Inventory'],['customers','Customers']]},
  {label:'Financial management',links:[['expenses','Expenses']]},
  {label:'Financial reports',admin:true,links:[['transactions','Transactions'],['profit-loss','Profit & Loss'],['order-costs','Unverified costs'],['refunds','Refunds'],['cod-remittances','COD remittances'],['settlements','Seller settlements'],['reports','Reports'],['coupons','Coupons']]},
  {label:'System management',admin:true,links:[['users','Users'],['audit','Audit log'],['cod-coverage','COD coverage'],['settings','Settings']]}
];
function AdminLayout(){
  const session=useSession();
  const [menuOpen,setMenuOpen]=useState(true),[dark,setDark]=useState(()=>localStorage.getItem('erd-operations-dark')==='true');
  useEffect(()=>{
    document.documentElement.classList.toggle('operations-dark',dark);
    localStorage.setItem('erd-operations-dark',String(dark));
    return ()=>document.documentElement.classList.remove('operations-dark');
  },[dark]);
  return <div className={`workspace admin-workspace${menuOpen?'':' admin-workspace-collapsed'}`}>
    <aside hidden={!menuOpen}><p className="eyebrow">Operations</p><nav aria-label="Administration" id="admin-navigation">{nav.filter(group=>!group.admin||isAdminRole(session.data?.user.role)).map(group=><div className="admin-nav-group" key={group.label}><p className="eyebrow">{group.label}</p>{group.links.map(([path,label])=><NavLink end={!path} to={path?`/admin/${path}`:'/admin'} key={label}>{label}</NavLink>)}</div>)}</nav></aside>
    <div className="workspace-body"><div className="actions admin-toolbar no-print"><button type="button" aria-expanded={menuOpen} aria-controls="admin-navigation" onClick={()=>setMenuOpen(!menuOpen)}>{menuOpen?'Hide menu':'Show menu'}</button><button type="button" aria-pressed={dark} onClick={()=>setDark(!dark)}>Dark mode</button></div><Outlet/></div>
  </div>;
}
function Dashboard(){return isAdminRole(useSession().data?.user.role)?<Reports dashboard/>:<StaffHome/>;}
function Notice({forbidden=false}:{forbidden?:boolean}){return <section className="card narrow"><h1>{forbidden?'Access forbidden':'Page not found'}</h1><p>{forbidden?'Your account does not have permission to view this page.':'The address you entered does not match a page.'}</p><Link to="/">Return to storefront</Link></section>;}
export function AppRoutes(){return <Routes><Route element={<Shell/>}>
  <Route path="forgot-password" element={<ForgotPassword/>}/><Route path="reset-password" element={<ResetPassword/>}/>
  <Route path="notifications" element={<Gate roles={['CUSTOMER','SELLER']}><Notifications/></Gate>}/>
  <Route index element={<Home/>}/><Route path="products" element={<Catalog/>}/><Route path="products/:id" element={<ProductDetails/>}/><Route path="login" element={<AuthForm key="sign-in"/>}/><Route path="register" element={<AuthForm key="register" register/>}/><Route element={<Gate roles={['CUSTOMER']}/> }><Route path="cart" element={<CartPage/>}/><Route path="checkout" element={<Checkout/>}/><Route path="orders" element={<Orders/>}/><Route path="orders/:id" element={<OrderDetails/>}/></Route><Route path="profile" element={<Gate><Profile/></Gate>}/>
  <Route element={<Gate roles={['SELLER']}/>}><Route path="seller" element={<SellerLayout/>}><Route index element={<SellerHome/>}/><Route path="products" element={<Resource key="seller-products" kind="products"/>}/><Route path="inventory" element={<Inventory/>}/><Route path="sales" element={<SellerSales/>}/><Route path="settlement" element={<SettlementLedger/>}/></Route></Route>
  <Route element={<Gate roles={['STAFF','ADMIN']}/> }><Route path="admin" element={<AdminLayout/>}>
    <Route path="tracking" element={<ShipmentTracking/>}/><Route element={<Gate roles={['ADMIN']}/>}><Route path="order-costs" element={<OrderCosts/>}/><Route path="cod-remittances" element={<CodRemittances/>}/><Route path="settlements" element={<SellerSettlements/>}/><Route path="cod-coverage" element={<CodCoverage/>}/></Route>
    <Route index element={<Dashboard/>}/><Route path="products" element={<Resource key="p" kind="products"/>}/><Route path="categories" element={<Resource key="c" kind="categories"/>}/><Route path="orders" element={<AdminOrders/>}/><Route path="inventory" element={<Inventory/>}/><Route path="sales" element={<Sales/>}/><Route path="customers" element={<Customers/>}/><Route path="expenses" element={<Resource key="e" kind="expenses"/>}/>
    <Route element={<Gate roles={['ADMIN']}/> }><Route path="users" element={<Users/>}/><Route path="reports" element={<Reports/>}/><Route path="coupons" element={<Resource key="k" kind="coupons"/>}/><Route path="audit" element={<Audit/>}/><Route path="transactions" element={<Transactions/>}/><Route path="settings" element={<BusinessSettings/>}/><Route path="profit-loss" element={<ProfitLoss/>}/><Route path="refunds" element={<Refunds/>}/></Route>
  </Route></Route><Route path="forbidden" element={<Notice forbidden/>}/><Route path="*" element={<Notice/>}/></Route></Routes>;}
const root=document.getElementById('root');
if(root){const client=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:10_000}}});createRoot(root).render(<StrictMode><QueryClientProvider client={client}><BrowserRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Suspense fallback={<Loading/>}><AppRoutes/></Suspense></BrowserRouter></QueryClientProvider></StrictMode>);}

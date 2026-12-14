import {useEffect,useState,type ReactNode} from 'react';
import {Link,NavLink,useLocation,useNavigate} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {get,homeForRole,queryString,type Cart,type User} from '../api/erd';
import {Icon,type ShopIcon} from './commerce-icons';
import {roleLabels} from '../auth-navigation';
import {NotificationsTab} from '../pages/notifications';
import './shop-ease.css';

export type SideLink={to:string;label:string;icon:ShopIcon;end?:boolean};
export function ShopLayout({user,title,links,extra,children,logout,pending}:{user:User;title:string;links:SideLink[];extra?:ReactNode;children:ReactNode;logout:()=>void;pending:boolean}){
  const location=useLocation(),navigate=useNavigate(),[open,setOpen]=useState(false),[search,setSearch]=useState('');
  const customer=user.role==='CUSTOMER',seller=user.role==='SELLER';
  const cart=useQuery({queryKey:['cart'],queryFn:()=>get<Cart>('/cart'),enabled:customer});
  const count=cart.data?.items.reduce((n,r)=>n+r.quantity,0)??0;
  useEffect(()=>{setOpen(false);},[location.pathname]);
  useEffect(()=>{setSearch(new URLSearchParams(location.search).get('search')??'');},[location.search]);
  const productPath=customer?'/products':seller?'/seller/products':'/admin/products';
  return <div className={`shop-ease ${customer?'se-customer':seller?'se-seller':'se-admin'}`}>
    {open&&<button className="se-backdrop" type="button" aria-label="Close menu" onClick={()=>setOpen(false)}/>}
    <aside id="shop-sidebar" className={`se-sidebar${open?' is-open':''}`}>
      <Link className="se-brand" to={homeForRole(user.role)}><span className="se-brand-mark"><Icon name={customer||seller?'bag':'cart'} size={26}/></span><span><strong>ShopEase</strong><small>{title}</small></span></Link>
      <nav aria-label={seller?'Seller navigation':'Workspace navigation'}>{links.map(l=><NavLink key={l.to} to={l.to} end={l.end} onClick={()=>setOpen(false)}><Icon name={l.icon}/><span>{l.label}</span>{l.to==='/cart'&&count>0&&<b className="se-count">{count}</b>}</NavLink>)}</nav>
      {extra}
      {(customer||seller)&&<div className="se-promo"><Icon name={seller?'shop':'bag'} size={34}/><strong>{seller?'Your Store, Your Business':'Sell with ShopEase'}</strong><p>{seller?'Manage your products and track your sales in one place.':'Grow your business with your own ShopEase storefront.'}</p><Link to={seller?'/seller/products':'/register?role=seller'}>{seller?'Manage listings':'Start selling'} <Icon name="arrow" size={15}/></Link></div>}
    </aside>
    <div className="se-workspace"><header className="se-header">
      <button className="se-icon-button se-mobile-menu" type="button" aria-label="Open navigation" aria-controls="shop-sidebar" aria-expanded={open} onClick={()=>setOpen(!open)}><Icon name="menu"/></button>
      <form className="se-search" role="search" onSubmit={e=>{e.preventDefault();navigate(productPath+queryString({search:search.trim()}));}}><Icon name="search" size={18}/><input aria-label="Search store products" placeholder={customer?'Search for products or categories…':'Search products…'} value={search} onChange={e=>setSearch(e.target.value)}/><button aria-label="Search" type="submit"><Icon name="search" size={18}/></button></form>
      <nav className="se-user-tools" aria-label="Main navigation">
        <NotificationsTab userId={user.id}/>
        {customer&&<><Link className="se-icon-button" aria-label="Saved products" to="/saved"><Icon name="heart"/></Link><Link className="se-icon-button" aria-label="Cart" to="/cart"><Icon name="cart"/>{count>0&&<i>{count}</i>}</Link></>}
        <details key={location.pathname} className="se-account"><summary aria-label="Account menu"><span className="se-avatar"><Icon name={seller?'shop':'user'} size={18}/></span><span className="se-account-text"><strong>{user.name}</strong><small>{roleLabels[user.role]}</small></span><Icon name="chevron" size={14}/></summary><div><Link to="/profile">My profile</Link>{!customer&&!seller&&<Link to="/profile/two-step-verification">Two-step verification</Link>}<button type="button" disabled={pending} onClick={logout}>{pending?'Signing out…':'Sign out'}</button></div></details>
      </nav>
    </header><main id="main" className="se-content">{children}</main></div>
  </div>;
}

import {useId,useState,type ReactNode} from 'react';
import {Link} from 'react-router-dom';
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {peso,productPhotoUrl,type Product} from '../api/erd';
import {Icon,type ShopIcon} from './commerce-icons';

export const day=()=>new Date(Date.now()+28_800_000).toISOString().slice(0,10);
export const monthStart=()=>`${day().slice(0,7)}-01`;
export const count=(n?:number)=>n===undefined?'—':n.toLocaleString('en-PH');
export const amount=(n?:number)=>n===undefined?'—':peso(n);
export const statusText=(s:string)=>({PENDING:'Pending',CONFIRMED:'Confirmed',PROCESSING:'Processing',SHIPPED:'In transit',DELIVERED:'Delivered',CANCELLED:'Cancelled',RETURNED:'Returned'} as Record<string,string>)[s]??s;
export function StatusMark({status}:{status:string}){return <span className={`se-status ${status.toLowerCase()}`}>{statusText(status)}</span>;}
export function Panel({title,icon,link,children,className='',id}:{title:string;icon?:ShopIcon;link?:[string,string];children:ReactNode;className?:string;id?:string}){return <section id={id} className={`se-panel ${className}`}><div className="se-panel-head"><h2>{icon&&<Icon name={icon} size={19}/>} {title}</h2>{link&&<Link to={link[0]}>{link[1]}</Link>}</div>{children}</section>;}
export function Metric({label,value,icon,current,previous}:{label:string;value:string;icon:ShopIcon;current?:number;previous?:number}){const percentage=current!==undefined&&previous!==undefined&&previous>0?(current-previous)/previous*100:undefined;return <article className="se-panel se-kpi"><span className="se-tile-icon"><Icon name={icon}/></span><div><span>{label}</span><strong>{value}</strong>{percentage!==undefined&&<small className={percentage>=0?'up':'down'}>{percentage>=0?'↑ +':'↓ '}{percentage.toFixed(1)}% <span className="se-sr">vs. previous period</span></small>}</div></article>;}
export function DateRange({from,to,setFrom,setTo}:{from:string;to:string;setFrom:(s:string)=>void;setTo:(s:string)=>void}){return <div className="se-date"><Icon name="calendar" size={18}/><label>From<input value={from} type="date" max={to} onChange={e=>setFrom(e.target.value)}/></label><label>To<input value={to} type="date" min={from} onChange={e=>setTo(e.target.value)}/></label></div>;}
export function ProductPhoto({product,name}:{product?:Pick<Product,'id'|'photo'|'imageUrl'>;name:string}){const [failed,setFailed]=useState(''),url=product?productPhotoUrl(product):null;return <span className="se-photo">{url&&url!==failed?<img src={url} alt={name} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(url)}/>:<Icon name="box" size={24}/>}</span>;}
const periodLabel=(value:string)=>new Date(value+'T00:00:00+08:00').toLocaleDateString('en-PH',{month:'short',day:'numeric',timeZone:'Asia/Manila'});
export function RevenueChart({rows,compact=false,label='Revenue'}:{rows:{period:string;value:number}[];compact?:boolean;label?:string}){
  const id=useId().replace(/:/g,'');
  if(!rows.length)return <p className="muted">No {label.toLowerCase()} to show for this period.</p>;
  return <div className={compact?'se-mini-chart':'se-chart'} role="img" aria-label={`${label} by date`}><ResponsiveContainer width="100%" height="100%"><AreaChart data={rows} margin={{top:8,right:8,bottom:2,left:compact?0:2}}><defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a757ef" stopOpacity={.45}/><stop offset="100%" stopColor="#a757ef" stopOpacity={.03}/></linearGradient></defs>{!compact&&<CartesianGrid vertical={false} stroke="#ebe3f4"/>}<XAxis dataKey="period" tickFormatter={periodLabel} fontSize={10} hide={compact} tickLine={false} axisLine={false}/><YAxis width={72} tickFormatter={v=>peso(v).replace(/\.00$/,'')} hide={compact} fontSize={10} tickLine={false} axisLine={false}/><Tooltip labelFormatter={periodLabel} formatter={v=>[peso(Number(v)),label]}/><Area type="monotone" dataKey="value" stroke="#7c2cce" strokeWidth={2.5} fill={`url(#${id})`} dot={{r:2.5,fill:'#7c2cce',strokeWidth:0}}/></AreaChart></ResponsiveContainer></div>;
}

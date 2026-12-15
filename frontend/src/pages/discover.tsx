import {useEffect,useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link,useLocation,useSearchParams} from 'react-router-dom';
import {api,peso,productPhotoUrl,queryString,type Product} from '../api/erd';
import {Empty,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {SoldBy} from '../components/sold-by';
import {useSession} from '../hooks/erd';
import {AddToCart,ListingPhoto} from './store';
import './discover.css';

function DiscoveryPost({item,customer,guest,returnTo}:{item:Product;customer:boolean;guest:boolean;returnTo:string}){
  const post=useRef<HTMLElement>(null),video=useRef<HTMLVideoElement>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const player=video.current,element=post.current;
    if(!player||!element||typeof IntersectionObserver==='undefined')return;
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting||entry.intersectionRatio<.6)player.pause();
      else if(!motion.matches){player.muted=true;void player.play().catch(()=>{});}
    },{threshold:.6});
    observer.observe(element);
    return ()=>observer.disconnect();
  },[item.videoUrl,failed]);
  return <article className="discovery-post" ref={post}>
    <div className="discovery-media">{item.videoUrl&&!failed?<video ref={video} src={item.videoUrl} poster={productPhotoUrl(item)??undefined} aria-label={`Product video: ${item.name}`} muted playsInline loop controls preload="none" onError={()=>setFailed(true)}/>:<ListingPhoto item={item}/>}</div>
    <div className="discovery-info">
      <SoldBy seller={item.seller}/>
      <h2><Link to={`/products/${item.id}`}>{item.name}</Link></h2>
      {item.description&&<p className="discovery-description">{item.description}</p>}
      <p><strong>{peso(item.price)}</strong> <span className="badge">{item.stock?`${item.stock} in stock`:'Out of stock'}</span></p>
      {customer?<AddToCart product={item}/>:guest&&item.stock>0&&<Link className="button primary" to="/login" state={{returnTo}}>Sign in to order</Link>}
    </div>
  </article>;
}

export default function Discover(){
  const [params,setParams]=useSearchParams(),location=useLocation(),session=useSession();
  const rawPage=Number(params.get('page'));
  const page=Number.isInteger(rawPage)&&rawPage>=1&&rawPage<=100000?rawPage:1;
  const path='/products'+queryString({page,limit:8});
  const result=useQuery({queryKey:['catalog',path],queryFn:()=>api<Product[]>(path)});
  return <section className="discovery" aria-labelledby="discover-title">
    <header className="discovery-header"><div><p className="eyebrow">Shop the feed</p><h1 id="discover-title">Discover</h1><p>Swipe up or scroll to browse products and meet their sellers.</p></div><Link to="/products">Browse catalog</Link></header>
    <ErrorMessage error={result.error} retry={()=>void result.refetch()}/>
    {result.isPending&&<Loading/>}
    {result.data?.data.length===0&&<Empty>No products on this page.</Empty>}
    {!!result.data?.data.length&&<div key={page} className="discovery-feed" role="region" aria-label="Shoppable product feed" tabIndex={0}>
      {result.data.data.map(item=><DiscoveryPost key={`${item.id}:${item.videoUrl??''}`} item={item} customer={session.data?.user.role==='CUSTOMER'} guest={session.data===null} returnTo={location.pathname+location.search}/>)}
    </div>}
    <Pagination meta={result.data?.meta} page={page} setPage={next=>setParams(next===1?{}:{page:String(next)})}/>
  </section>;
}

import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api,localDate,queryString,send} from '../api/erd';
import {useAction,useSession} from '../hooks/erd';
import {Empty,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {Icon} from '../components/commerce-icons';

type NotificationFeed={unread:number;items:{id:string;orderId:string|null;verificationId:string|null;title:string;readAt:string|null;createdAt:string}[]};
const useNotifications=(userId:string,page=1,filter='all')=>useQuery({queryKey:['notifications',userId,page,filter],queryFn:()=>api<NotificationFeed>('/notifications'+queryString({page,limit:15,filter})),refetchInterval:15_000});

export function NotificationsTab({userId}:{userId:string}){
  const feed=useNotifications(userId);
  const unread=feed.data?.data.unread??0;
  return <Link className="se-icon-button" to="/notifications" aria-label={unread?`Notifications, ${unread} unread`:'Notifications'}><Icon name="bell"/>{unread>0&&<i aria-hidden="true">{unread>99?'99+':unread}</i>}</Link>;
}

export function Notifications(){
  const user=useSession().data!.user;
  const [page,setPage]=useState(1),[filter,setFilter]=useState('all');
  const feed=useNotifications(user.id,page,filter),client=useQueryClient();
  const mark=useAction((id?:string)=>send(id?`/notifications/${id}/read`:'/notifications/read','PATCH'));
  const data=feed.data?.data;
  useEffect(()=>{if(page>1&&feed.data?.meta&&page>Math.max(1,Math.ceil(feed.data.meta.total/feed.data.meta.limit)))setPage(p=>p-1);},[feed.data?.meta,page]);
  const target=(orderId:string)=>user.role==='CUSTOMER'?`/orders/${orderId}`:user.role==='SELLER'?`/seller/orders?order=${orderId}`:`/admin/orders?search=${orderId}`;
  return <section aria-labelledby="notifications-heading">
    <div className="heading"><h1 id="notifications-heading">Notifications</h1><div className="actions"><button type="button" disabled={feed.isFetching} onClick={()=>void client.invalidateQueries({queryKey:['notifications',user.id]})}>Refresh alerts</button>{!!data?.unread&&<button type="button" disabled={mark.isPending} onClick={()=>mark.mutate(undefined)}>Mark all as read</button>}</div></div>
    <label>Show alerts<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="all">All notifications</option><option value="unread">Unread only</option></select></label>
    <ErrorMessage error={feed.error} retry={()=>void feed.refetch()}/><ErrorMessage error={mark.error}/>
    {feed.isPending&&<Loading/>}
    {data?.items.length===0&&<Empty>{filter==='unread'?'You’re all caught up.':'Your updates will appear here.'}</Empty>}
    {!!data?.items.length&&<><p className="muted">{data.unread} unread</p><ul className="notification-list">{data.items.map(item=><li key={item.id} className="card">
      <div className="heading"><h2>{item.title}</h2>{!item.readAt&&<span className="badge">Unread</span>}</div>
      <p className="muted">{item.orderId?`Order ${item.orderId.slice(0,8)} · `:item.verificationId?'Business verification · ':''}{localDate(item.createdAt)}</p>
      <div className="actions">{item.orderId?<Link to={target(item.orderId)}>View order</Link>:item.verificationId&&<Link to={`/${user.role==='SELLER'?'seller':'admin'}/verifications/${item.verificationId}`}>View verification</Link>}{!item.readAt&&<button type="button" disabled={mark.isPending} onClick={()=>mark.mutate(item.id)}>Mark as read</button>}</div>
    </li>)}</ul></>}<Pagination meta={feed.data?.meta} page={page} setPage={setPage}/>
  </section>;
}

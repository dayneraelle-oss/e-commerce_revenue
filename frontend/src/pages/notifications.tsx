import {NavLink,Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {get,localDate,send} from '../api/erd';
import {useAction,useSession} from '../hooks/erd';
import {Empty,ErrorMessage,Loading} from '../components/erd-ui';

type NotificationFeed={unread:number;items:{id:string;orderId:string;title:string;readAt:string|null;createdAt:string}[]};
const useNotifications=(userId:string)=>useQuery({queryKey:['notifications',userId],queryFn:()=>get<NotificationFeed>('/notifications'),refetchInterval:30_000});

export function NotificationsTab({userId}:{userId:string}){
  const feed=useNotifications(userId);
  const unread=feed.data?.unread??0;
  return <NavLink to="/notifications" aria-label={unread?`Notifications, ${unread} unread`:undefined}>Notifications{unread>0&&<> <span className="badge">{unread>99?'99+':unread}</span></>}</NavLink>;
}

export function Notifications(){
  const user=useSession().data!.user;
  const feed=useNotifications(user.id);
  const mark=useAction((id?:string)=>send(id?`/notifications/${id}/read`:'/notifications/read','PATCH'));
  return <section aria-labelledby="notifications-heading">
    <div className="heading"><h1 id="notifications-heading">Notifications</h1>{!!feed.data?.unread&&<button type="button" disabled={mark.isPending} onClick={()=>mark.mutate(undefined)}>Mark all as read</button>}</div>
    <ErrorMessage error={feed.error} retry={()=>void feed.refetch()}/><ErrorMessage error={mark.error}/>
    {feed.isPending&&<Loading/>}
    {feed.data?.items.length===0&&<Empty>Your order updates will appear here.</Empty>}
    {!!feed.data?.items.length&&<><p className="muted">Showing your 30 most recent notifications.</p><ul className="notification-list">{feed.data.items.map(item=><li key={item.id} className="card">
      <div className="heading"><h2>{item.title}</h2>{!item.readAt&&<span className="badge">Unread</span>}</div>
      <p className="muted">Order {item.orderId.slice(0,8)} · {localDate(item.createdAt)}</p>
      <div className="actions">{user.role==='CUSTOMER'&&<Link to={`/orders/${item.orderId}`}>View order</Link>}{!item.readAt&&<button type="button" disabled={mark.isPending} onClick={()=>mark.mutate(item.id)}>Mark as read</button>}</div>
    </li>)}</ul></>}
  </section>;
}

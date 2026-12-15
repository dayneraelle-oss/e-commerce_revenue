import {Link} from 'react-router-dom';
import type {Order,Status} from '../api/erd';
import {PackageSummary} from './package-fulfillment';
import './order-delivery.css';

const stages=[
  {status:'PENDING',label:'Order placed',detail:'We received your order and are waiting for confirmation.'},
  {status:'CONFIRMED',label:'Confirmed',detail:'ShopEase confirmed your order.'},
  {status:'PROCESSING',label:'Preparing',detail:'Your order is being prepared for shipment.'},
  {status:'SHIPPED',label:'In transit',detail:'Your order has shipped. Check with the courier for the latest delivery estimate.'},
  {status:'DELIVERED',label:'Delivered',detail:'Your order was marked as delivered.'},
] satisfies {status:Status;label:string;detail:string}[];

const issues={
  FAILED:{label:'Delivery unsuccessful',detail:'The courier could not complete delivery. Check here for further updates.'},
  REFUSED:{label:'Delivery refused',detail:'The delivery was recorded as refused.'},
  RETURNING:{label:'Returning to sender',detail:'The parcel is on its way back to the sender.'},
  RETURNED:{label:'Returned to sender',detail:'The parcel was returned to the sender.'},
};
const cancelled={label:'Cancelled',detail:'This order is cancelled and will not be delivered.'};
type DeliveryState=Pick<Order,'status'|'deliveryIssue'>;

function deliveryUpdate(order:DeliveryState){
  return (order.deliveryIssue&&issues[order.deliveryIssue])||stages.find(stage=>stage.status===order.status)||cancelled;
}
export const deliveryLabel=(order:DeliveryState)=>deliveryUpdate(order).label;

export function OrderDelivery({order,refresh,refreshing}:{order:Pick<Order,'status'|'deliveryIssue'|'carrier'|'trackingNumber'|'shipments'>;refresh:()=>void;refreshing:boolean}){
  const update=deliveryUpdate(order);
  const current=stages.findIndex(stage=>stage.status===order.status);
  return <section className="card order-delivery no-print" aria-labelledby="order-delivery-title">
    <div className="heading"><h2 id="order-delivery-title">Delivery progress</h2><button type="button" onClick={refresh} disabled={refreshing}>{refreshing?'Refreshing…':'Refresh delivery status'}</button></div>
    {order.shipments?.length?<>
      <p role="status">{order.status==='CANCELLED'?'This order was cancelled.':`${order.shipments.filter(parcel=>parcel.status==='DELIVERED').length} of ${order.shipments.length} packages delivered`}</p>
      <div className="delivery-packages">{order.shipments.map(parcel=><article className="card" key={parcel.id}><PackageSummary parcel={parcel} cancelled={order.status==='CANCELLED'}/></article>)}</div>
      <p className="muted delivery-ownership">Each seller packs and hands off their own package. The courier delivers it, and ShopEase verifies delivery updates. <Link to="/notifications">View order notifications</Link></p>
    </>:<>
    <div role="status"><p><strong>{update.label}</strong></p><p>{update.detail}</p></div>
    {current>=0&&<ol className="delivery-stages" aria-label="Delivery stages" role="list">{stages.map((stage,index)=>{
      const active=index===current&&!order.deliveryIssue;
      return <li key={stage.status} aria-current={active?'step':undefined}>
        <strong>{stage.label}</strong><small>{active?'Current stage':index<=current?'Reached':'Not yet reached'}</small>
      </li>;
    })}</ol>}
    {(order.carrier||order.trackingNumber)?<dl className="delivery-tracking">
      {order.carrier&&<div><dt>Courier</dt><dd>{order.carrier}</dd></div>}
      {order.trackingNumber&&<div><dt>Tracking number</dt><dd>{order.trackingNumber}</dd></div>}
    </dl>:current>=0&&current<stages.length-1&&<p className="muted">Tracking details haven’t been added yet.</p>}
    <p className="muted delivery-ownership">ShopEase manages shipment updates. The listed courier handles delivery. <Link to="/notifications">View order notifications</Link></p>
    </>}
  </section>;
}

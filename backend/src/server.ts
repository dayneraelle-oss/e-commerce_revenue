import {createApp} from './app';
import {db} from './core';
import {deliverOrderUpdates} from './services/notification-delivery';
import {syncOpenShipments} from './services/courier';
const port=Number(process.env.PORT??4000);
const http=createApp().listen(port,process.env.ERD_BIND_HOST??'0.0.0.0',()=>{
  const address=http.address();
  if(address && typeof address!=='string') console.log(`ERD API listening on ${address.port}`);
});
let running:Promise<unknown>|undefined;
const timer=setInterval(()=>{if(!running)running=Promise.allSettled([deliverOrderUpdates(),syncOpenShipments()]).then(results=>{if(results.some(r=>r.status==='rejected'))console.error('COD background maintenance failed');}).finally(()=>{running=undefined;});},60_000);
timer.unref();
for(const signal of ['SIGINT','SIGTERM'] as const) process.on(signal,()=>{clearInterval(timer);http.close(()=>{void Promise.resolve(running).then(()=>db.$disconnect()).finally(()=>process.exit(0));});});

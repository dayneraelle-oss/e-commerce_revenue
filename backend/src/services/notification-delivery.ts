import {db} from '../core';

const MAX_ATTEMPTS=6;
function mobile(value:unknown){
  if(typeof value!=='string')return null;
  const phone=value.replace(/[ ()-]/g,'').replace(/^09/,'+639');
  return /^\+[1-9][0-9]{7,14}$/.test(phone)?phone:null;
}
export async function deliverOrderUpdates(){
  const channels:string[]=[];
  if(process.env.RESEND_API_KEY&&process.env.ORDER_EMAIL_FROM)channels.push('EMAIL');
  if(process.env.TWILIO_ACCOUNT_SID&&process.env.TWILIO_AUTH_TOKEN&&process.env.TWILIO_FROM)channels.push('SMS');
  if(!channels.length)return;
  const jobs=await db.notificationDelivery.findMany({where:{channel:{in:channels},sentAt:null,attempts:{lt:MAX_ATTEMPTS},nextAttemptAt:{lte:new Date()}},include:{notification:{include:{user:{select:{email:true,active:true,orderSmsOptIn:true}},order:{select:{address:true}}}}},take:12,orderBy:{nextAttemptAt:'asc'}});
  for(const job of jobs){
    const where={notificationId:job.notificationId,channel:job.channel};
    const claim=await db.notificationDelivery.updateMany({where:{...where,attempts:job.attempts,sentAt:null,nextAttemptAt:{lte:new Date()}},data:{attempts:{increment:1},nextAttemptAt:new Date(Date.now()+2**job.attempts*5*60_000)}});
    if(!claim.count)continue;
    const n=job.notification;
    const message=`${n.title} · Order ${n.orderId.slice(0,8)}. Sign in to view your order.`;
    try{
      if(n.user.active){
        let response:Response|undefined;
        if(job.channel==='EMAIL')response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(8000),redirect:'error',headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`erd-order-${n.id}`},body:JSON.stringify({from:process.env.ORDER_EMAIL_FROM,to:[n.user.email],subject:n.title,text:message})});
        else if(n.user.orderSmsOptIn){
          const address=n.order.address as {phone?:unknown}|null;
          const to=mobile(address?.phone),sid=process.env.TWILIO_ACCOUNT_SID??'';
          if(to&&/^AC[0-9a-f]{32}$/i.test(sid))response=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,{method:'POST',signal:AbortSignal.timeout(8000),redirect:'error',headers:{Authorization:`Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`},body:new URLSearchParams({To:to,From:process.env.TWILIO_FROM??'',Body:message})});
        }
        if(response&&!response.ok)throw new Error('Delivery rejected');
      }
      await db.notificationDelivery.updateMany({where:{...where,attempts:job.attempts+1},data:{sentAt:new Date()}});
    }catch{console.warn('Order update delivery deferred',{notificationId:n.id,channel:job.channel,attempt:job.attempts+1});}
  }
}

import 'dotenv/config';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {emailConfigured,sendStoreEmail} from '../src/services/email';

async function run(){
  const [mode,value]=process.argv.slice(2);
  if(mode==='email'){
    const recipient=z.string().email().parse(value);
    if(!emailConfigured('recovery')||!emailConfigured('order'))throw new Error('Configure senders for both store email channels');
    for(const channel of ['recovery','order'] as const){
      await sendStoreEmail(channel,recipient,`ShopEase ${channel} email check`,'Your ShopEase email provider accepted this test message.',`erd-email-check-${randomUUID()}`);
      console.log(`${channel} email accepted; confirm delivery in your inbox.`);
    }
  }else if(mode==='courier'){
    const id=z.string().trim().min(1).max(200).parse(value);
    const {checkCourierShipment}=await import('../src/services/courier');
    console.log('Courier shipment read:',await checkCourierShipment(id));
  }else throw new Error('Use email <your test inbox> or courier <known provider shipment ID>');
}
run().catch(error=>{console.error(error instanceof Error&&!(error instanceof z.ZodError)?error.message:'Invalid check arguments');process.exitCode=1;});

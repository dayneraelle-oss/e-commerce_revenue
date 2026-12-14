import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function authenticatorSecret(){
  const bits=Array.from(randomBytes(20),byte=>byte.toString(2).padStart(8,'0')).join('');
  return bits.match(/.{5}/g)!.map(chunk=>alphabet[parseInt(chunk,2)]).join('');
}
export function authenticatorCounter(secret:string,code:string,now=Date.now()){
  if(!/^\d{6}$/.test(code))return null;
  const bits=Array.from(secret,letter=>alphabet.indexOf(letter).toString(2).padStart(5,'0')).join('');
  const key=Buffer.from(bits.match(/.{8}/g)!.map(chunk=>parseInt(chunk,2)));
  const current=Math.floor(now/30_000);
  for(const counter of [current,current-1,current+1]){
    if(counter<0)continue;
    const input=Buffer.alloc(8);input.writeBigUInt64BE(BigInt(counter));
    const hmac=createHmac('sha1',key).update(input).digest();
    const value=(hmac.readUInt32BE(hmac[19]&15)&0x7fffffff)%1_000_000;
    if(timingSafeEqual(Buffer.from(code),Buffer.from(String(value).padStart(6,'0'))))return counter;
  }
  return null;
}
function key(root:string){return createHmac('sha256',root).update('erd-admin-mfa-v1').digest();}
export function sealSecret(root:string,context:string,value:string){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(root),iv);
  cipher.setAAD(Buffer.from(context));
  const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');
}
export function unsealSecret(root:string,context:string,encoded:string){
  try{
    const input=Buffer.from(encoded,'base64url'),cipher=createDecipheriv('aes-256-gcm',key(root),input.subarray(0,12));
    cipher.setAAD(Buffer.from(context));cipher.setAuthTag(input.subarray(12,28));
    return Buffer.concat([cipher.update(input.subarray(28)),cipher.final()]).toString('utf8');
  }catch{return null;}
}
export const mfaRecoveryCodes=()=>Array.from({length:8},()=>randomBytes(12).toString('hex'));
export const hashRecoveryCode=(code:string)=>createHash('sha256').update(code).digest('hex');

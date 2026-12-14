import {createHash,randomBytes} from 'node:crypto';
import {db} from '../core';
import {emailConfigured,sendStoreEmail} from './email';

export const digestResetToken=(token:string)=>createHash('sha256').update(token).digest('hex');
export const recoveryConfigured=()=>emailConfigured('recovery');

export async function sendPasswordReset(email:string,origin:string){
  const user=await db.user.findUnique({where:{email},select:{id:true,active:true,passwordHash:true}});
  if(!user?.active||!user.passwordHash) return;
  const token=randomBytes(32).toString('hex');
  const resetTokenHash=digestResetToken(token);
  const now=Date.now();
  const updated=await db.user.updateMany({where:{id:user.id,active:true,passwordHash:user.passwordHash,
    OR:[{resetExpiresAt:null},{resetExpiresAt:{lte:new Date(now+14*60_000)}}]},
    data:{resetTokenHash,resetExpiresAt:new Date(now+15*60_000)}});
  if(!updated.count) return;
  const link=new URL('/reset-password',origin);
  link.hash=new URLSearchParams({token}).toString();
  try{
    await sendStoreEmail('recovery',email,'Reset your ShopEase password',`Use this link within 15 minutes to choose a new password:\n\n${link.href}\n\nIf you did not request this, you can ignore this email.`,`erd-reset-${resetTokenHash}`);
  }catch(error){
    await db.user.updateMany({where:{id:user.id,resetTokenHash},data:{resetTokenHash:null,resetExpiresAt:null}});
    throw error;
  }
}

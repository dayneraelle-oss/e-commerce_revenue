import {createHash,randomBytes} from 'node:crypto';
import {db} from '../core';

export const digestResetToken=(token:string)=>createHash('sha256').update(token).digest('hex');
export const recoveryConfigured=()=>Boolean(process.env.RESEND_API_KEY?.trim()&&process.env.PASSWORD_RESET_FROM?.trim());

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
    const response=await fetch('https://api.resend.com/emails',{
      method:'POST',signal:AbortSignal.timeout(5000),
      headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json'},
      body:JSON.stringify({from:process.env.PASSWORD_RESET_FROM,to:[email],subject:'Reset your Revenue Store password',
        text:`Use this link within 15 minutes to choose a new password:\n\n${link.href}\n\nIf you did not request this, you can ignore this email.`})
    });
    if(!response.ok) throw new Error('Mail provider declined request');
  }catch(error){
    await db.user.updateMany({where:{id:user.id,resetTokenHash},data:{resetTokenHash:null,resetExpiresAt:null}});
    throw error;
  }
}

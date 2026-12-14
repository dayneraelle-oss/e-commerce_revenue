const config=(purpose:'order'|'recovery')=>{
  const key=process.env.RESEND_API_KEY?.trim();
  const from=(purpose==='order'?process.env.ORDER_EMAIL_FROM:process.env.PASSWORD_RESET_FROM)?.trim()||process.env.TRANSACTIONAL_EMAIL_FROM?.trim();
  return key&&from?{key,from}:null;
};
export const emailConfigured=(purpose:'order'|'recovery')=>!!config(purpose);

export async function sendStoreEmail(purpose:'order'|'recovery',to:string,subject:string,text:string,idempotencyKey?:string){
  const settings=config(purpose);if(!settings)throw new Error('Store email is not configured');
  const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(8000),redirect:'error',headers:{Authorization:`Bearer ${settings.key}`,'Content-Type':'application/json',...(idempotencyKey?{'Idempotency-Key':idempotencyKey}:{})},body:JSON.stringify({from:settings.from,to:[to],subject,text})});
  if(!response.ok)throw new Error(`Email provider rejected request (HTTP ${response.status})`);
}

async function main(){
  const origin=new URL(process.env.ERD_STOREFRONT_ORIGIN??'');
  if(origin.protocol!=='https:'||origin.href!==`${origin.origin}/`||origin.username||origin.password)throw new Error('Set ERD_STOREFRONT_ORIGIN to the public HTTPS storefront origin.');
  const call=async(path)=>fetch(new URL(path,origin),{redirect:'error',signal:AbortSignal.timeout(12000)});
  const home=await call('/');
  if(!home.ok||!(await home.text()).includes('id="root"'))throw new Error('Storefront HTML was not served.');
  const health=await call('/api/v1/health');
  if(!health.ok||(await health.json())?.data?.status!=='ok')throw new Error('Same-origin API/database health check failed.');
  const session=await call('/api/v1/auth/me');
  if(session.status!==401)throw new Error('Anonymous session did not return 401.');
  const providers=await call('/api/v1/auth/providers');
  if(!providers.ok)throw new Error('Auth provider configuration check failed.');
  const data=(await providers.json())?.data;
  const missing=[['google','Google authentication'],['passwordRecovery','password recovery email'],['orderEmail','order email']].filter(([key])=>data?.[key]!==true).map(([,label])=>label);
  if(missing.length)throw new Error(`Hosted API is missing configuration for: ${missing.join(', ')}.`);
  console.log('Hosted storefront, same-origin API, database, and provider configuration passed. Complete Google sign-in, email delivery, and a COD order separately.');
}
main().catch(e=>{console.error(e instanceof TypeError?'Set ERD_STOREFRONT_ORIGIN and verify network access.':e.message);process.exitCode=1;});

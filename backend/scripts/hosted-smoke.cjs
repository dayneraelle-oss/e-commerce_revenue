async function main(){
  const origin=new URL(process.env.ERD_STOREFRONT_ORIGIN??'');
  if(origin.protocol!=='https:'||origin.href!==`${origin.origin}/`||origin.username||origin.password)throw new Error('Set ERD_STOREFRONT_ORIGIN to the public HTTPS storefront origin.');
  const call=async(path)=>fetch(new URL(path,origin),{redirect:'error',signal:AbortSignal.timeout(12000)});
  const home=await call('/');
  if(!home.ok||!(await home.text()).includes('id="root"'))throw new Error('Storefront HTML was not served.');
  const health=await call('/api/v1/health');
  if(!health.ok||(await health.json())?.data?.status!=='ok')throw new Error('Same-origin API/database health check failed.');
  const vouchers=await call('/api/v1/vouchers?page=1&limit=12');
  if(vouchers.status===404)throw new Error('The voucher API route is missing. Deploy the current backend and check the storefront API rewrite.');
  if(!vouchers.ok||!Array.isArray((await vouchers.json().catch(()=>null))?.data))throw new Error('Same-origin voucher listing check failed.');
  const session=await call('/api/v1/auth/session');
  if(!session.ok||(await session.json())?.data!==null)throw new Error('The anonymous session check did not return an empty session.');
  const providers=await call('/api/v1/auth/providers');
  if(!providers.ok)throw new Error('Auth provider configuration check failed.');
  const data=(await providers.json())?.data;
  const missing=[['google','Google authentication'],['passwordRecovery','password recovery email'],['orderEmail','order email']].filter(([key])=>data?.[key]!==true).map(([,label])=>label);
  if(missing.length)throw new Error(`Hosted API is missing configuration for: ${missing.join(', ')}.`);
  console.log('Hosted storefront, same-origin API, database, voucher listing, and provider configuration passed. Complete Google sign-in, email delivery, and a COD order separately.');
}
main().catch(e=>{console.error(e instanceof TypeError?'Set ERD_STOREFRONT_ORIGIN and verify network access.':e.message);process.exitCode=1;});

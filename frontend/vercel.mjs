function backendOrigin(value){
  try{
    const input=value?.trim();
    if(!/^https:\/\/[^/?#\\@]+\/?$/i.test(input??'')) throw new Error();
    const url=new URL(input);
    if(url.hostname==='your-api.onrender.com') throw new Error();
    return url.origin;
  }catch{
    throw new Error('Set ERD_BACKEND_ORIGIN in Vercel to the deployed HTTPS API origin (no path).');
  }
}

export const config={
  buildCommand:'node scripts/check-deployment.mjs && npm run build',
  rewrites:[
    {source:'/api/v1/:path*',destination:`${backendOrigin(process.env.ERD_BACKEND_ORIGIN)}/api/v1/:path*`},
    {source:'/((?!api/|assets/|.*\\.[^/]+$).*)',destination:'/index.html'},
  ],
};

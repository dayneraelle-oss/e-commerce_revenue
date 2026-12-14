import {readFileSync} from 'node:fs';
import {loadEnv} from 'vite';

const env={...loadEnv('production',process.cwd(),'VITE_'),...process.env};
const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
const destination=config.rewrites?.find(rule=>rule.source==='/api/v1/:path*')?.destination;
const errors=[];
try{
  const url=new URL(destination);
  if(url.protocol!=='https:'||url.hostname==='your-api.onrender.com'||url.username||url.password||url.pathname!=='/api/v1/:path*'||url.search||url.hash) throw new Error();
}catch{errors.push('Set the HTTPS backend origin in the API rewrite in frontend/vercel.json.');}
if(env.VITE_API_URL?.trim()&&env.VITE_API_URL.trim()!=='/api/v1') errors.push('Set VITE_API_URL=/api/v1 to keep session requests same-origin.');
const googleSettings=['VITE_FIREBASE_API_KEY','VITE_FIREBASE_AUTH_DOMAIN','VITE_FIREBASE_PROJECT_ID','VITE_FIREBASE_APP_ID'];
if(googleSettings.some(name=>env[name]?.trim())){
  for(const name of googleSettings.filter(name=>!env[name]?.trim())) errors.push(`Set ${name} to complete the Google sign-in configuration.`);
}
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}

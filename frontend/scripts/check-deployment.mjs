import {loadEnv} from 'vite';

const env={...loadEnv('production',process.cwd(),'VITE_'),...process.env};
const errors=[];
try{
  await import('../vercel.mjs');
}catch(error){errors.push(error.message);}
if(env.VITE_API_URL?.trim()&&env.VITE_API_URL.trim()!=='/api/v1') errors.push('Set VITE_API_URL=/api/v1 to keep session requests same-origin.');
const googleSettings=['VITE_FIREBASE_API_KEY','VITE_FIREBASE_AUTH_DOMAIN','VITE_FIREBASE_PROJECT_ID','VITE_FIREBASE_APP_ID'];
if(googleSettings.some(name=>env[name]?.trim())){
  for(const name of googleSettings.filter(name=>!env[name]?.trim())) errors.push(`Set ${name} to complete the Google sign-in configuration.`);
}
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}

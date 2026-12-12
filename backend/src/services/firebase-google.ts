import {getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {z} from 'zod';
import {Problem} from '../core';

export const firebaseGoogleEnabled=()=>Boolean(process.env.FIREBASE_PROJECT_ID?.trim());
export async function verifyGoogleLogin(token:string){
  const projectId=process.env.FIREBASE_PROJECT_ID?.trim();
  if(!projectId) throw new Problem(503,'GOOGLE_UNAVAILABLE','Google sign-in is not configured on the server.');
  if(process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Problem(503,'GOOGLE_UNAVAILABLE','Google sign-in requires a live Firebase project.');
  const name=`google-sign-in:${projectId}`;
  const app=getApps().find(item=>item.name===name)??initializeApp({projectId},name);
  const invalid=()=>new Problem(401,'INVALID_GOOGLE_LOGIN','Google sign-in could not be verified. Please try again.');
  const decoded=await getAuth(app).verifyIdToken(token).catch(()=>{throw invalid();});
  const email=z.string().trim().email().max(254).safeParse(decoded.email);
  if(decoded.firebase?.sign_in_provider!=='google.com'||decoded.email_verified!==true||!email.success||!decoded.uid||decoded.uid.length>128) throw invalid();
  return {uid:decoded.uid,email:email.data.toLowerCase(),name:(typeof decoded.name==='string'?decoded.name.trim().slice(0,200):'')||email.data.split('@')[0].slice(0,200)};
}

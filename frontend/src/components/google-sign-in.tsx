import {useMutation,useQuery} from '@tanstack/react-query';
import {useNavigate} from 'react-router-dom';
import {get,send,type Session,type SignupRole} from '../api/erd';
import {useSessionUpdate} from '../hooks/erd';
import {ErrorMessage} from './erd-ui';

const config={
  apiKey:import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
  authDomain:import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
  projectId:import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim(),
  appId:import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
};
const configured=Object.values(config).every(Boolean);
async function prepareGoogle(){
  const [{getApps,initializeApp},{initializeAuth,browserPopupRedirectResolver,inMemoryPersistence,GoogleAuthProvider,signInWithPopup,signOut}]=await Promise.all([import('firebase/app'),import('firebase/auth')]);
  const app=getApps().find(app=>app.name==='erd-google')??initializeApp(config,'erd-google');
  const auth=initializeAuth(app,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver});
  return async()=>{
    const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
    try{return await (await signInWithPopup(auth,provider)).user.getIdToken();}
    catch(error){
      const code=(error as {code?:string})?.code;
      if(code==='auth/unauthorized-domain') throw new Error('This storefront domain is not authorized in Firebase.');
      if(code==='auth/popup-blocked') throw new Error('Allow pop-ups for this site and try again.');
      if(code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request') throw new Error('Google sign-in was cancelled.');
      if(code==='auth/operation-not-allowed') throw new Error('The store has not enabled Google sign-in in Firebase.');
      if(code==='auth/network-request-failed') throw new Error('Could not reach Google. Check your connection and try again.');
      if(code==='auth/account-exists-with-different-credential') throw new Error('This email already uses a different sign-in method. Use your existing sign-in method first.');
      throw new Error('Could not complete Google sign-in. Please try again.');
    }finally{await signOut(auth).catch(()=>{});}
  };
}

export function GoogleSignIn({link=false,onStart,signupRole}:{link?:boolean;onStart?:()=>void;signupRole?:SignupRole}){
  const navigate=useNavigate(),update=useSessionUpdate();
  const settings=useQuery({queryKey:['auth-providers'],queryFn:()=>get<{google:boolean}>('/auth/providers'),enabled:configured});
  const popup=useQuery({queryKey:['firebase-google-popup'],queryFn:prepareGoogle,enabled:settings.data?.google===true,staleTime:Infinity});
  const action=useMutation({mutationFn:async({token,role}:{token:Promise<string>;role?:SignupRole})=>send<Session|null>(link?'/auth/link-google':'/auth/google','POST',{idToken:await token,...(!link&&role?{role}:{})}),onSuccess:session=>{
    if(!session) return;
    update(session);navigate(session.user.role==='CUSTOMER'?'/products':session.user.role==='SELLER'?'/seller':'/admin',{replace:true});
  }});
  if(!configured) return signupRole?<p role="status">Google registration is unavailable right now.</p>:null;
  if(settings.data&&!settings.data.google) return <p>Google sign-in is not enabled on the server.</p>;
  return <div className={link?undefined:'google-entry'}>
    <ErrorMessage error={action.error??settings.error??popup.error}/>
    <button type="button" className={link?undefined:'primary'} disabled={!popup.data||action.isPending} onClick={()=>{if(popup.data){onStart?.();action.mutate({token:popup.data(),role:signupRole});}}}>{link?'Connect Google account':'Continue with Google'}</button>
    {!link&&<p className="muted">Use your Google account without creating a store password.</p>}
    {link&&action.isSuccess&&<p role="status">Google account connected.</p>}
  </div>;
}

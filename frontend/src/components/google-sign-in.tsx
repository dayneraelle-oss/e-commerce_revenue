import {useMutation,useQuery} from '@tanstack/react-query';
import {useLocation,useNavigate} from 'react-router-dom';
import {send,type Session,type SignupRole} from '../api/erd';
import {afterSignIn} from '../auth-navigation';
import {useAuthProviders,useSessionUpdate} from '../hooks/erd';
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

export function GoogleSignIn({link=false,disabled=false,onStart,onFinish,signupRole}:{link?:boolean;disabled?:boolean;onStart?:()=>void;onFinish?:()=>void;signupRole?:SignupRole}){
  const navigate=useNavigate(),update=useSessionUpdate(),{state}=useLocation();
  const settings=useAuthProviders(configured);
  const popup=useQuery({queryKey:['firebase-google-popup'],queryFn:prepareGoogle,enabled:settings.data?.google===true,staleTime:Infinity});
  const action=useMutation({mutationFn:async({token,role}:{token:Promise<string>;role?:SignupRole})=>send<Session|null>(link?'/auth/link-google':'/auth/google','POST',{idToken:await token,...(!link&&role?{role}:{})}),onSuccess:session=>{
    if(!session) return;
    update(session);navigate(afterSignIn(session.user.role,state),{replace:true});
  },onSettled:()=>onFinish?.()});
  if(!configured) return null;
  if(settings.data&&!settings.data.google) return <p>Google sign-in is not enabled on the server.</p>;
  return <div className={link?undefined:'google-entry'}>
    <ErrorMessage error={action.error??settings.error??popup.error} retry={settings.error?()=>void settings.refetch():popup.error?()=>void popup.refetch():undefined}/>
    <button type="button" className={link?undefined:'primary'} disabled={disabled||!popup.data||action.isPending} onClick={()=>{if(popup.data){onStart?.();action.mutate({token:popup.data(),role:signupRole});}}}>{action.isPending?'Waiting for Google…':settings.isFetching||popup.isFetching?'Loading Google sign-in…':link?'Connect Google account':'Continue with Google'}</button>
    {action.isPending&&<p className="muted" role="status">Finish signing in in the Google window.</p>}
    {!link&&<p className="muted">{signupRole=== 'SELLER'?'Use a Google account that isn’t already linked to a customer account.':signupRole?'Use your Google account to register.':'If you signed up with Google, use this option to access your account.'}</p>}
    {link&&action.isSuccess&&<p role="status">Google account connected.</p>}
  </div>;
}

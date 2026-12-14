import {useMutation} from '@tanstack/react-query';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {send} from '../api/erd';
import {ErrorMessage,Loading} from '../components/erd-ui';
import {useAuthProviders,useSessionUpdate} from '../hooks/erd';

export function ForgotPassword(){
  const providers=useAuthProviders();
  const action=useMutation({mutationFn:(email:string)=>send('/auth/forgot-password','POST',{email})});
  return <section className="card narrow"><h1>Forgot password?</h1>{action.isSuccess?<p role="status">If an active account uses that email, we'll send a reset link. Check your inbox and spam folder.</p>:providers.isPending?<Loading/>:providers.error?<ErrorMessage error={providers.error} retry={()=>void providers.refetch()}/>:providers.data?.passwordRecovery===false?<p role="status">This store hasn’t set up password reset emails. If you signed up with Google, use Google to sign in. Otherwise, contact the store operator for help.</p>:<form onSubmit={event=>{event.preventDefault();action.mutate(String(new FormData(event.currentTarget).get('email')));}}><label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required/></label><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending}>{action.isPending?'Sending…':'Send reset link'}</button></form>}<p><Link to="/login">Back to sign in</Link></p></section>;
}

export function ResetPassword(){
  const token=new URLSearchParams(useLocation().hash.slice(1)).get('token');
  const navigate=useNavigate(),update=useSessionUpdate();
  const action=useMutation({mutationFn:(password:string)=>send('/auth/reset-password','POST',{token,password}),onSuccess:()=>{update(null);navigate('/reset-password',{replace:true});}});
  return <section className="card narrow"><h1>Reset password</h1>{action.isSuccess?<p role="status">Password changed. Sign in with your new password.</p>:/^[a-f0-9]{64}$/.test(token??'')?<form onSubmit={event=>{event.preventDefault();action.mutate(String(new FormData(event.currentTarget).get('password')));}}><label>New password<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required/></label><ErrorMessage error={action.error}/><button className="primary" disabled={action.isPending}>Reset password</button></form>:<p>Open the link from your password reset email.</p>}<p><Link to={action.isSuccess?'/login':'/forgot-password'}>{action.isSuccess?'Sign in':'Request a new link'}</Link></p></section>;
}

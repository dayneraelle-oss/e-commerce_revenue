import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ApiError,get,setSession,type AuthProviders,type Session} from '../api/erd';
export const useAuthProviders=(enabled=true)=>useQuery({queryKey:['auth-providers'],queryFn:()=>get<AuthProviders>('/auth/providers'),enabled});
export const useSession=()=>useQuery({queryKey:['session'],retry:false,queryFn:async({signal})=>{
  try{const s=await get<Session>('/auth/me');if(!signal.aborted) setSession(s);return s;}catch(e){if(e instanceof ApiError&&e.status===401){if(!signal.aborted) setSession(null);return null;}throw e;}
}});
export function useSessionUpdate(){const client=useQueryClient();return (session:Session|null)=>{
  void client.cancelQueries({queryKey:['session'],exact:true});
  setSession(session);client.removeQueries({predicate:q=>q.queryKey[0]!=='session'});client.setQueryData(['session'],session);
};}
export function useAction<T,Result>(fn:(value:T)=>Promise<Result>){const client=useQueryClient();return useMutation({mutationFn:fn,onSuccess:async()=>{await client.invalidateQueries({predicate:q=>q.queryKey[0]!=='session'});}});}

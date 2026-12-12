import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ApiError,get,setSession,type Session} from '../api/erd';
export const useSession=()=>useQuery({queryKey:['session'],retry:false,queryFn:async()=>{
  try{const s=await get<Session>('/auth/me');setSession(s);return s;}catch(e){if(e instanceof ApiError&&e.status===401){setSession(null);return null;}throw e;}
}});
export function useSessionUpdate(){const client=useQueryClient();return (session:Session|null)=>{
  setSession(session);client.removeQueries({predicate:q=>q.queryKey[0]!=='session'});client.setQueryData(['session'],session);
};}
export function useAction<T,Result>(fn:(value:T)=>Promise<Result>){const client=useQueryClient();return useMutation({mutationFn:fn,onSuccess:async()=>{await client.invalidateQueries({predicate:q=>q.queryKey[0]!=='session'});}});}

import {useEffect,useRef,type ReactNode} from 'react';
import {ApiError,type Page} from '../api/erd';
export function ErrorMessage({error,retry}:{error:unknown;retry?:()=>void}){
  if(!error) return null;
  return <div className="error" role="alert"><strong>{error instanceof Error?error.message:'Something went wrong.'}</strong>{error instanceof ApiError&&error.fields.length>0&&<ul>{error.fields.map((f,i)=><li key={i}>{f.field?`${f.field}: `:''}{f.message}</li>)}</ul>}{retry&&<button type="button" onClick={retry}>Try again</button>}</div>;
}
export function Loading(){return <div role="status" className="skeleton">Loading…</div>;}
export function Empty({children}:{children:ReactNode}){return <div className="empty">{children}</div>;}
export function Pagination({meta,page,setPage}:{meta?:Page;page:number;setPage:(p:number)=>void}){
  if(!meta || meta.total<=meta.limit&&page===1) return null;
  return <nav className="pagination" aria-label="Pagination"><button type="button" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {Math.max(1,Math.ceil(meta.total/meta.limit))}</span><button type="button" disabled={page*meta.limit>=meta.total} onClick={()=>setPage(page+1)}>Next</button></nav>;
}
export function Dialog({title,children,close}:{title:string;children:ReactNode;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close();}}><div className="dialog-title"><h2>{title}</h2><button type="button" onClick={close} aria-label="Close dialog">✕</button></div>{children}</dialog>;
}
export function Confirm({title,children,close,confirm,pending,error}:{title:string;children:ReactNode;close:()=>void;confirm:()=>void;pending:boolean;error:unknown}){
  return <Dialog title={title} close={close}><p>{children}</p><ErrorMessage error={error}/><div className="actions"><button onClick={close}>Go back</button><button className="primary" onClick={confirm} disabled={pending}>{pending?'Working…':'Confirm'}</button></div></Dialog>;
}
export const statuses=['PENDING','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED'] as const;

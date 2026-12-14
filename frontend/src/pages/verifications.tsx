import {useState,type FormEvent} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link,useNavigate,useParams} from 'react-router-dom';
import {api,download,get,localDate,queryString,send,uploadVerificationDocument} from '../api/erd';
import {Empty,ErrorMessage,Loading,Pagination} from '../components/erd-ui';
import {useAction,useSession} from '../hooks/erd';

const path='/verifications';
const registries=['DTI','SEC','CDA','OTHER'];
const extensions:Record<string,string>={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'};
type Application={id:string;businessName:string;registry:string;status:'PENDING'|'APPROVED'|'REJECTED';reviewerId:string|null;createdAt:string};
type Thread=Application&{registrationNumber:string;decisionNote:string|null;seller:{name:string};reviewer:{name:string}|null;messages:{id:string;senderId:string;body:string|null;mediaType:string|null;createdAt:string}[]};

function ReleaseReview({id,onReleased}:{id:string;onReleased?:()=>void}){
  const [reason,setReason]=useState('');
  const release=useAction(()=>send(`${path}/${id}/release`,'POST',{reason}));
  return <details><summary>Return to review queue</summary><form onSubmit={e=>{e.preventDefault();release.mutate(undefined,{onSuccess:onReleased});}}>
    <p>Another administrator can claim the application. The reason is saved in the audit log.</p>
    <label>Reason for returning review<textarea value={reason} onChange={e=>setReason(e.target.value)} required maxLength={2000}/></label>
    <ErrorMessage error={release.error}/><button disabled={release.isPending||!reason.trim()}>Return to queue</button>
  </form></details>;
}

export function VerificationList({admin=false}:{admin?:boolean}){
  const navigate=useNavigate(),user=useSession().data!.user;
  const [scope,setScope]=useState(admin?'queue':'mine'),[page,setPage]=useState(1);
  const base=`/${admin?'admin':'seller'}${path}`;
  const list=useQuery({queryKey:['verifications',user.id,scope,page],queryFn:()=>api<Application[]>(path+queryString({scope,page,limit:15}))});
  const create=useAction((body:Record<string,FormDataEntryValue>)=>send<Application>(path,'POST',body));
  const claim=useAction((id:string)=>send(`${path}/${id}/claim`,'POST'));
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    create.mutate(Object.fromEntries(new FormData(event.currentTarget)),{onSuccess:app=>navigate(`${base}/${app.id}`)});
  }
  return <section>
    <h1>Business verification</h1>
    {admin?<label>Applications<select value={scope} onChange={e=>{setScope(e.target.value);setPage(1);}}><option value="queue">Awaiting a reviewer</option><option value="mine">Assigned to me</option>{user.role==='SUPER_ADMIN'&&<option value="assigned">All assigned pending reviews</option>}</select></label>:
      <form className="card" onSubmit={submit}><h2>Start an application</h2><p>Enter your business registration details. You can attach supporting documents after submitting.</p>
        <label>Registered business name<input name="businessName" required maxLength={200}/></label>
        <label>Registry<select name="registry">{registries.map(registry=><option key={registry} value={registry}>{registry==='OTHER'?'Other':registry}</option>)}</select></label>
        <label>Registration number<input name="registrationNumber" required maxLength={100}/></label>
        <ErrorMessage error={create.error}/><button className="primary" disabled={create.isPending}>Submit application</button>
      </form>}
    <ErrorMessage error={list.error} retry={()=>void list.refetch()}/><ErrorMessage error={claim.error}/>
    {list.isPending&&<Loading/>}
    {list.data?.data.length===0&&<Empty>No applications here yet.</Empty>}
    {!!list.data?.data.length&&<ul className="notification-list">{list.data.data.map(app=><li className="card" key={app.id}>
      <h2>{app.businessName}</h2><p>{app.registry} · {app.status} · {localDate(app.createdAt)}</p>
      {admin&&scope==='queue'?<button type="button" disabled={claim.isPending} onClick={()=>claim.mutate(app.id,{onSuccess:()=>navigate(`${base}/${app.id}`)})}>Claim review</button>:scope==='assigned'?<ReleaseReview id={app.id}/>:<Link to={`${base}/${app.id}`}>Open application</Link>}
    </li>)}</ul>}
    <Pagination meta={list.data?.meta} page={page} setPage={setPage}/>
  </section>;
}

export function VerificationThread({admin=false}:{admin?:boolean}){
  const {id}=useParams(),user=useSession().data!.user,navigate=useNavigate();
  const [body,setBody]=useState(''),[note,setNote]=useState(''),[decision,setDecision]=useState('APPROVED');
  const endpoint=`${path}/${id}`;
  const query=useQuery({queryKey:['verifications',user.id,id],queryFn:()=>get<Thread>(endpoint)});
  const reply=useAction((body:string)=>send(`${endpoint}/messages`,'POST',{body}));
  const upload=useAction((file:File)=>uploadVerificationDocument(id!,file));
  const decide=useAction(()=>send(`${endpoint}/decision`,'POST',{status:decision,note}));
  const attachment=useAction(({id,mediaType}:{id:string;mediaType:string})=>download(`${endpoint}/documents/${id}`,`verification-document.${extensions[mediaType]??'bin'}`));
  const thread=query.data;
  return <section>
    <Link to={`/${admin?'admin':'seller'}${path}`}>Back to applications</Link>
    {query.isPending&&<Loading/>}<ErrorMessage error={query.error} retry={()=>void query.refetch()}/>
    {thread&&<>
      <h1>{thread.businessName}</h1><p>{thread.registry} · {thread.registrationNumber} · {thread.status}</p>
      <p>Seller: {thread.seller.name} · Reviewer: {thread.reviewer?.name??'Awaiting assignment'}</p>
      {thread.decisionNote&&<div className="card"><h2>Review decision</h2><p style={{whiteSpace:'pre-wrap'}}>{thread.decisionNote}</p></div>}
      <h2>Review conversation</h2>
      {thread.messages.length===0&&<Empty>No messages or documents yet.</Empty>}
      <ErrorMessage error={attachment.error}/>
      <ul className="notification-list">{thread.messages.map(message=><li className="card" key={message.id}>
        <p className="muted">{message.senderId===user.id?'You':admin?thread.seller.name:thread.reviewer?.name??'Reviewer'} · {localDate(message.createdAt)}</p>
        {message.body&&<p style={{whiteSpace:'pre-wrap'}}>{message.body}</p>}
        {message.mediaType&&<button type="button" disabled={attachment.isPending} onClick={()=>attachment.mutate({id:message.id,mediaType:message.mediaType!})}>Download document ({extensions[message.mediaType]?.toUpperCase()})</button>}
      </li>)}</ul>
      {thread.status==='PENDING'&&<>
        <form className="card" onSubmit={e=>{e.preventDefault();reply.mutate(body,{onSuccess:()=>setBody('')});}}>
          <label>Message<textarea value={body} onChange={e=>setBody(e.target.value)} required maxLength={2000}/></label>
          <ErrorMessage error={reply.error}/><button disabled={reply.isPending||!body.trim()}>Send message</button>
        </form>
        <form className="card" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,file=new FormData(form).get('document');if(file instanceof File)upload.mutate(file,{onSuccess:()=>form.reset()});}}>
          <label>Document (PDF, JPEG, or PNG; up to 4 MB)<input name="document" type="file" required accept={Object.keys(extensions).join(',')}/></label>
          <ErrorMessage error={upload.error}/><button disabled={upload.isPending}>Upload document</button>
        </form>
        {admin&&<><form className="card" onSubmit={e=>{e.preventDefault();decide.mutate();}}><h2>Record decision</h2>
          <label>Decision<select value={decision} onChange={e=>setDecision(e.target.value)}><option value="APPROVED">Approve</option><option value="REJECTED">Reject</option></select></label>
          <label>Decision note<textarea value={note} onChange={e=>setNote(e.target.value)} required maxLength={2000}/></label>
          <ErrorMessage error={decide.error}/><button className="primary" disabled={decide.isPending||!note.trim()}>Save decision</button>
        </form><ReleaseReview id={thread.id} onReleased={()=>navigate('/admin/verifications')}/></>}
      </>}
    </>}
  </section>;
}

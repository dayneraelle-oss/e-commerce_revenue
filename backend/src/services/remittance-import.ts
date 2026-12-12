import {createHmac,randomUUID} from 'node:crypto';
import {type Prisma} from '@prisma/client';
import {z} from 'zod';
import {audit,conflict,db,id,Problem,serial,text} from '../core';
import {sessionSecret} from '../middleware/auth';

const header=['order_id','tracking_number','reference','received_centavos','fee_centavos'];
const cents=z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().max(2147483647));
function parse(csv:string){
  const invalid=()=>{throw new Problem(422,'INVALID_STATEMENT','Use the required CSV header, valid CSV quoting and at most 100 statement rows');};
  const records:{line:number;cells:string[]}[]=[];
  let cells:string[]=[],value='',state:'start'|'bare'|'quoted'|'closed'='start',line=1;
  const field=()=>{cells.push(value.trim());value='';state='start';};
  const row=()=>{field();if(cells.some(Boolean))records.push({line,cells});cells=[];line++;};
  for(let i=csv.charCodeAt(0)===0xfeff?1:0;i<csv.length;i++){
    const c=csv[i];
    if(state==='quoted'){
      if(c==='"'){if(csv[i+1]==='"'){value+='"';i++;}else state='closed';}
      else if(c==='\r'||c==='\n')invalid(); else value+=c;
    }else if(c===',')field();
    else if(c==='\r'||c==='\n'){if(c==='\r'&&csv[i+1]==='\n')i++;row();}
    else if(c==='"'){if(state!=='start')invalid();state='quoted';}
    else {if(state==='closed')invalid();state='bare';value+=c;}
  }
  if(state==='quoted')invalid();
  row();
  const first=records.shift();
  if(!first||first.cells.join(',')!==header.join(',')||first.cells.length!==5||!records.length||records.length>100)invalid();
  return records.map(({line,cells})=>{
    const [orderId='',trackingNumber='',reference='',received='',fee='']=cells;
    const valid=z.tuple([id.or(z.literal('')),text.max(120).or(z.literal('')),text,cents,cents]).safeParse([orderId,trackingNumber,reference,received,fee]);
    return {line,orderId:orderId.toLowerCase(),trackingNumber,reference,received:valid.success?valid.data[3]:null,fee:valid.success?valid.data[4]:null,valid:valid.success&&cells.length===5&&!!(orderId||trackingNumber)};
  });
}

async function match(tx:Prisma.TransactionClient,rows:ReturnType<typeof parse>){
  const valid=rows.filter(r=>r.valid);
  const orders=await tx.order.findMany({where:{OR:[{id:{in:valid.map(r=>r.orderId).filter(Boolean)}},{trackingNumber:{in:valid.map(r=>r.trackingNumber).filter(Boolean)}}]},select:{id:true,trackingNumber:true,payments:{where:{method:'COD'},select:{id:true,paidAt:true,amount:true,remittance:{select:{reference:true,received:true,fee:true}}}}}});
  const results=rows.map(({valid,...row})=>{
    const candidates=orders.filter(o=>(!row.orderId||o.id===row.orderId)&&(!row.trackingNumber||o.trackingNumber===row.trackingNumber));
    const eligible=candidates.length===1?candidates[0].payments:[];
    const p=eligible.length===1?eligible[0]:undefined;
    const variance=p&&row.received!==null&&row.fee!==null?row.received+row.fee-p.amount:null;
    const status=!valid?'INVALID':candidates.length>1||eligible.length>1?'AMBIGUOUS':!p?'UNMATCHED':!p.paidAt?'NOT_COLLECTED':p.remittance?p.remittance.reference===row.reference&&p.remittance.received===row.received&&p.remittance.fee===row.fee?'ALREADY_RECORDED':'EXISTING_CONFLICT':variance!==0||row.fee!>p.amount?'VARIANCE':'READY';
    return {...row,paymentId:p?.id??null,matchedOrderId:p?candidates[0].id:null,expected:p?.amount??null,variance,status};
  });
  const counts=new Map<string,number>();
  for(const r of results)if(r.paymentId&&r.status!=='INVALID')counts.set(r.paymentId,(counts.get(r.paymentId)??0)+1);
  return results.map(r=>r.paymentId&&(counts.get(r.paymentId)??0)>1&&r.status!=='INVALID'?{...r,status:'DUPLICATE'}:r);
}
const sign=(operator:string,rows:Awaited<ReturnType<typeof match>>)=>createHmac('sha256',sessionSecret()).update(JSON.stringify([operator,rows])).digest('hex');
export const statementBody=z.object({csv:z.string().min(1).max(24000)}).strict();
export async function previewStatement(csv:string,operator:string){
  const rows=await match(db,parse(csv));
  return {rows,token:sign(operator,rows)};
}
export async function importStatement(csv:string,operator:string,token:string){
  const parsed=parse(csv);
  return serial(async tx=>{
    const rows=await match(tx,parsed);
    if(sign(operator,rows)!==token)conflict('The statement or matching data changed. Run the preview again');
    const ready=rows.filter(r=>r.status==='READY');
    if(!ready.length)conflict('There are no new matched rows to import');
    const reconciledAt=new Date();
    await tx.codRemittance.createMany({data:ready.map(r=>({paymentId:r.paymentId!,reference:r.reference,received:r.received!,fee:r.fee!,reconciledAt}))});
    const batchId=randomUUID();
    await audit(tx,operator,'COD_REMITTANCES_IMPORTED','CodRemittanceBatch',batchId,{paymentIds:ready.map(r=>r.paymentId),count:ready.length});
    return {count:ready.length,batchId};
  });
}

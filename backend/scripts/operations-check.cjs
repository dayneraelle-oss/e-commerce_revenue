const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
require('dotenv').config({path:path.join(__dirname,'..','.env')});

async function main(){
  const {ERD_MONITOR_ORIGIN,OPERATIONS_MONITOR_TOKEN,ERD_ALERT_WEBHOOK}=process.env;
  const origin=new URL(ERD_MONITOR_ORIGIN??'');
  if(origin.protocol!=='https:'||origin.href!==`${origin.origin}/`||origin.username||origin.password||!OPERATIONS_MONITOR_TOKEN||OPERATIONS_MONITOR_TOKEN.length<32)throw new Error('Set the HTTPS monitoring origin and operations token.');
  const findings=[];
  try{
    const response=await fetch(`${origin.origin}/api/v1/health/operations`,{headers:{Authorization:`Bearer ${OPERATIONS_MONITOR_TOKEN}`},signal:AbortSignal.timeout(10000),redirect:'error'});
    const {data}=await response.json();
    if(!data||typeof data.unpaidDelivered!=='number')findings.push(`Operations endpoint returned ${response.status} or invalid data`);
    else for(const [name,count] of Object.entries(data))if(count>0)findings.push(`${name}: ${count}`);
    if(!response.ok&&!findings.length)findings.push(`Operations endpoint returned ${response.status}`);
  }catch{findings.push('Operations endpoint unavailable');}
  if(process.env.ERD_MONITOR_BACKUP==='true'){
    const folder=process.env.ERD_BACKUP_DIR||path.join(process.env.LOCALAPPDATA||os.homedir(),'ERD','backups');
    function recent(file,hours){try{return Date.now()-fs.statSync(path.join(folder,file)).mtimeMs<=hours*3_600_000;}catch{return false;}}
    let archives=[];try{archives=fs.readdirSync(folder).filter(file=>/^erd-.*\.dump$/.test(file));}catch{}
    if(!archives.some(file=>recent(file,26)))findings.push('No backup archive within 26 hours');
    if(!recent('restore-check.json',8*24))findings.push('No successful restore check within 8 days');
  }
  if(!findings.length){console.log('Operations checks passed.');return;}
  const text=`ERD ${origin.hostname}: ${findings.join('; ')}`;
  console.error(text);process.exitCode=1;
  if(ERD_ALERT_WEBHOOK){
    const url=new URL(ERD_ALERT_WEBHOOK);if(url.protocol!=='https:')throw new Error('Alert webhook must use HTTPS.');
    const result=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text}),signal:AbortSignal.timeout(10000),redirect:'error'});
    if(!result.ok)throw new Error('Alert webhook rejected the message.');
  }
}
main().catch(()=>{console.error('Could not run operations checks or deliver the alert. Check monitoring configuration.');process.exitCode=1;});

const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'..','.env')});

function pgBin(){
  if(process.env.PG_BIN) return process.env.PG_BIN;
  if(process.platform!=='win32') return '';
  const root=path.join(process.env.ProgramFiles||'C:\\Program Files','PostgreSQL');
  if(!fs.existsSync(root)) return '';
  return fs.readdirSync(root).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).map(v=>path.join(root,v,'bin')).find(bin=>fs.existsSync(path.join(bin,'pg_dump.exe')))??'';
}

function main(){
  const [mode,archiveArg]=process.argv.slice(2);
  if(!['backup','restore-check'].includes(mode)||(mode==='restore-check'&&!archiveArg)) throw new Error('Use backup or restore-check <archive>.');
  const url=new URL((mode==='restore-check'?process.env.ERD_RESTORE_DATABASE_URL:undefined)||process.env.DATABASE_URL);
  if(!['postgres:','postgresql:'].includes(url.protocol)) throw new Error('Expected a PostgreSQL connection URL.');
  const password=decodeURIComponent(url.password);
  url.password='';
  for(const key of ['schema','connection_limit','pool_timeout','pgbouncer','statement_cache_size','socket_timeout','sslaccept']) url.searchParams.delete(key);
  const bin=pgBin(),env={...process.env,PGPASSWORD:password};
  function run(name,args){
    const executable=bin?path.join(bin,`${name}${process.platform==='win32'?'.exe':''}`):name;
    const result=spawnSync(executable,args,{env,stdio:'inherit'});
    if(result.error||result.status!==0) throw new Error(`${name} failed. Check PostgreSQL client tools and database permissions.`);
  }
  if(mode==='backup'){
    const folder=process.env.ERD_BACKUP_DIR||path.join(process.env.LOCALAPPDATA||os.homedir(),'ERD','backups');
    fs.mkdirSync(folder,{recursive:true,mode:0o700});
    const archive=path.join(folder,`erd-${new Date().toISOString().replace(/[:.]/g,'-')}-${process.pid}.dump`);
    try{run('pg_dump',['--no-password','--format=custom','--file',`${archive}.partial`,'--dbname',url.href]);fs.renameSync(`${archive}.partial`,archive);}
    finally{fs.rmSync(`${archive}.partial`,{force:true});}
    console.log(`Backup saved: ${archive}`);
    return;
  }
  const archive=path.resolve(archiveArg);
  if(!fs.statSync(archive).isFile()) throw new Error('Expected a backup archive file.');
  const tempDb=`erd_restore_${Date.now()}_${process.pid}_test`;
  const restored=new URL(url);
  restored.pathname=`/${tempDb}`;
  run('psql',['--no-password','--no-psqlrc','-v','ON_ERROR_STOP=1','--dbname',url.href,'-c',`CREATE DATABASE ${tempDb}`]);
  try{
    run('pg_restore',['--no-password','--exit-on-error','--no-owner','--no-privileges','--dbname',restored.href,archive]);
    run('psql',['--no-password','--no-psqlrc','-v','ON_ERROR_STOP=1','--dbname',restored.href,'-c',`SELECT (SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied_migrations, (SELECT count(*) FROM "Product") AS products, (SELECT count(*) FROM "Order") AS orders`]);
    console.log('Restore check passed in an isolated database.');
  }finally{run('psql',['--no-password','--no-psqlrc','-v','ON_ERROR_STOP=1','--dbname',url.href,'-c',`DROP DATABASE ${tempDb}`]);}
  const folder=process.env.ERD_BACKUP_DIR||path.join(process.env.LOCALAPPDATA||os.homedir(),'ERD','backups');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  fs.writeFileSync(path.join(folder,'restore-check.json'),JSON.stringify({archive:path.basename(archive),checkedAt:new Date().toISOString()}),{mode:0o600});
}

try{main();}catch(error){console.error(error instanceof TypeError?'Check DATABASE_URL and the backup command.':error.message);process.exitCode=1;}

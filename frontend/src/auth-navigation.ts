import {homeForRole,type Role} from './api/erd';

export const roleLabels:Record<Role,string>={CUSTOMER:'Customer',SELLER:'Seller',STAFF:'Staff',ADMIN:'Admin',SUPER_ADMIN:'Super Admin'};

export function requestedPage(state:unknown):string|undefined{
  if(!state||typeof state!=='object'||!('returnTo' in state)||typeof state.returnTo!=='string')return;
  const target=state.returnTo;
  if(!target.startsWith('/')||/[\\\s\u0000-\u001f\u007f]/.test(target))return;
  const base='https://store.invalid';
  try{
    const url=new URL(target,base);
    if(url.origin!==base||/^\/(?:login|register|forbidden|forgot-password|reset-password)(?:\/|$)/i.test(url.pathname)||/^\/(?:\/|%2f|%5c)/i.test(url.pathname))return;
    return url.pathname+url.search+url.hash;
  }catch{return;}
}

export function afterSignIn(role:Role,state:unknown){
  const target=requestedPage(state);
  const area=target?.split(/[/?#]/)[1];
  const permitted=area==='admin'?['STAFF','ADMIN','SUPER_ADMIN'].includes(role):area==='seller'?role==='SELLER':area&&['dashboard','saved','cart','checkout','orders','track-order','spending'].includes(area)?role==='CUSTOMER':true;
  return target&&permitted?target:homeForRole(role);
}

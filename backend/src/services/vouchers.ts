import {z} from 'zod';
import {conflict,positiveMoney} from '../core';

export const couponBody=z.object({code:z.string().trim().regex(/^[\w-]{2,40}$/).transform(v=>v.toUpperCase()),type:z.enum(['FIXED','PERCENT']),value:positiveMoney,expiry:z.string().datetime({offset:true}).transform(s=>new Date(s)),usageLimit:z.number().int().min(1).max(1_000_000).nullable().default(null),active:z.boolean().default(true)}).strict();
export function couponValid(v:{type:'FIXED'|'PERCENT';value:number;usageLimit:number|null;used?:number}){
  if(v.type==='PERCENT'&&v.value>100) conflict('Percentage discounts cannot exceed 100%');
  if(v.usageLimit!==null&&v.usageLimit<(v.used??0)) conflict('Usage limit cannot be lower than the number of redemptions');
}

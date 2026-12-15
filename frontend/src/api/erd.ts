export type Role='CUSTOMER'|'SELLER'|'STAFF'|'ADMIN'|'SUPER_ADMIN';
export const isAdminRole=(role?:Role)=>role==='ADMIN'||role==='SUPER_ADMIN';
export const homeForRole=(role:Role)=>role==='CUSTOMER'?'/dashboard':role==='SELLER'?'/seller':'/admin';
export type SignupRole=Extract<Role,'CUSTOMER'|'SELLER'>;
export type AuthProviders={google:boolean;passwordRecovery:boolean;courier?:boolean};
export type Status='PENDING'|'CONFIRMED'|'PROCESSING'|'SHIPPED'|'DELIVERED'|'CANCELLED';
export type Method='COD'|'DEMO_ONLINE'|'CARD_ONLINE';
export type User={id:string;email:string;name:string;role:Role;active:boolean};
export type Session={user:User;csrfToken:string;demoPaymentsEnabled:boolean;cardPaymentsEnabled:boolean};
export type Page={page:number;limit:number;total:number};
export type Category={id:string;name:string;active:boolean};
export type Product={id:string;name:string;sku:string;description:string;price:number;cost?:number;stock:number;imageUrl:string|null;videoUrl?:string|null;active:boolean;categoryId:string;category?:Category;photo?:{id:string;updatedAt:string}|null;sellerId?:string|null;seller?:{id:string;name:string}|null};
export type Cart={items:{id:string;quantity:number;product:Product}[];subtotal:number;shipping:number};
export type Address={recipient:string;street:string;city:string;province:string;postalCode:string;phone:string};
export type SavedAddress={id:string;details:Address};
export type Quote={subtotal:number;discount:number;shipping:number;tax:number;total:number;quoteToken:string};
export type ReturnRequest={id:string;orderItemId:string;quantity:number;reason:string;status:'REQUESTED'|'APPROVED'|'REJECTED'|'COMPLETED';decisionNote:string|null};
export type Refund={id:string;amount:number;reason:string;merchandise:number;shipping:number;tax:number;refundedAt:string;lines:{orderItemId:string;amount:number;resalableQuantity:number}[]};
export type Payment={id:string;method:Method;status:string;amount:number;paidAt:string|null;attempt:number;refunds:Refund[]};
export type PackageStatus='PENDING'|'READY'|'SHIPPED'|'DELIVERED'|'FAILED'|'REFUSED'|'RETURNING'|'RETURNED';
export type OrderPackage={id:string;sellerId?:string|null;sellerName:string;collectAmount:number;status:PackageStatus;carrier:string|null;trackingNumber:string|null;lastLocation?:string|null;locationRecordedAt?:string|null;updatedAt:string;items?:{name:string;quantity:number}[]};
export type Order={id:string;status:Status;total:number;subtotal:number;discount:number;shipping:number;tax:number;createdAt:string;address:Address;carrier:string|null;trackingNumber:string|null;reservationExpiresAt:string|null;deliveryIssue:'FAILED'|'REFUSED'|'RETURNING'|'RETURNED'|null;shipments?:OrderPackage[];items:{id:string;name:string;sku:string;quantity:number;unitPrice:number;discount:number;returnRequests:ReturnRequest[]}[];payments:Payment[];customer?:User};
type Envelope<T>={data:T;meta?:Page};
// Local requests go through the Vite proxy, even when an old .env points to the legacy API.
export const apiBase=import.meta.env.DEV?'/api/v1':(import.meta.env.VITE_API_URL||'').trim().replace(/\/+$/,'').replace(/\/api(?:\/v1)?$/,'')+'/api/v1';
let csrfToken='';
export function setSession(session:Session|null){csrfToken=session?.csrfToken??'';}
export class ApiError extends Error {
  constructor(public status:number,public code:string,message:string,public fields:{field:string;message:string}[]=[]){super(message);}
}
async function request(path:string,init?:{method?:string;body?:unknown;key?:string;file?:File}){
  try{
    const response=await fetch(`${apiBase}${path}`,{credentials:'include',signal:AbortSignal.timeout(init?.file?30000:15000),method:init?.method??'GET',headers:{...(init?.file?{'Content-Type':init.file.type}:init?.body!==undefined?{'Content-Type':'application/json'}:{}),...(csrfToken?{'X-CSRF-Token':csrfToken}:{}),...(init?.key?{'Idempotency-Key':init.key}:{})},body:init?.file??(init?.body===undefined?undefined:JSON.stringify(init.body))});
    if(!response.ok){const problem=(await response.json().catch(()=>null))?.error;throw new ApiError(response.status,problem?.code??'HTTP_ERROR',problem?.message??`Request failed (${response.status})`,problem?.fields);}
    return response;
  }catch(error){if(error instanceof ApiError) throw error;throw new ApiError(0,'NETWORK','Could not reach the service. Check your connection and retry.');}
}
export async function api<T>(path:string,init?:{method?:string;body?:unknown;key?:string}):Promise<Envelope<T>>{return (await request(path,init)).json();}
export async function get<T>(path:string){return (await api<T>(path)).data;}
export async function send<T>(path:string,method:string,body?:unknown,key?:string){return (await api<T>(path,{method,body,key})).data;}
export async function uploadPhoto(id:string,file:File){return (await request(`/admin/products/${id}/photo`,{method:'PUT',file})).json();}
export async function uploadVerificationDocument(id:string,file:File){await request(`/verifications/${id}/documents`,{method:'POST',file});}
export const productPhotoUrl=(product:Pick<Product,'id'|'photo'|'imageUrl'>)=>product.photo?`${apiBase}/products/${product.id}/photo?v=${encodeURIComponent(product.photo.updatedAt)}`:product.imageUrl;
export async function download(path:string,name:string){const url=URL.createObjectURL(await (await request(path)).blob());const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export const queryString=(fields:Record<string,string|number|undefined>)=>{const p=new URLSearchParams();for(const [key,value] of Object.entries(fields)) if(value!==undefined && value!=='') p.set(key,String(value));return `?${p}`;};
export const peso=(value:number)=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(value/100);
export const localDate=(value:string)=>new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium'}).format(new Date(value));
export const displayMethod=(method:Method)=>method==='COD'?'Cash on delivery':method==='CARD_ONLINE'?'Card payment (Stripe)':'Simulated online payment';

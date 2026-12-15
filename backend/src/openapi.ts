const object=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',properties,required});
const string={type:'string'}, integer={type:'integer'}, boolean={type:'boolean'}, uuid={type:'string',format:'uuid'}, dateTime={type:'string',format:'date-time'};
const enumOf=(...values:string[])=>({...string,enum:values});
const ref=(name:string)=>({$ref:`#/components/schemas/${name}`});
const array=(items:unknown)=>({type:'array',items});
const status=enumOf('PENDING','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED'), method=enumOf('COD','DEMO_ONLINE','CARD_ONLINE'), role=enumOf('CUSTOMER','SELLER','STAFF','ADMIN','SUPER_ADMIN');
const returnStatus=enumOf('REQUESTED','APPROVED','REJECTED','COMPLETED');
const paymentStatus=enumOf('UNPAID','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED');
const base={id:uuid,createdAt:dateTime,updatedAt:dateTime};
const productInput={name:string,sku:string,description:string,price:integer,cost:integer,categoryId:uuid,imageUrl:{type:'string',format:'uri',nullable:true},videoUrl:{type:'string',format:'uri',nullable:true},active:boolean};
const categoryInput={name:string,active:boolean};
const couponInput={code:string,type:enumOf('FIXED','PERCENT'),value:integer,expiry:dateTime,usageLimit:{...integer,nullable:true},active:boolean};
const expenseInput={category:string,amount:integer,description:string,incurredAt:dateTime};
const address=object({recipient:string,street:string,city:string,province:string,postalCode:string,phone:string});
const refundLine={orderItemId:uuid,amount:integer,resalableQuantity:integer};
const refundInput={reason:string,shipping:integer,tax:integer,physicalReturnAccepted:boolean,returnRequestId:uuid,providerRefundId:string,lines:array(object(refundLine,['orderItemId','amount']))};
const {cost:_, ...publicProduct}=productInput;
const schemas={
  Error:object({error:object({code:string,message:string,fields:array(object({field:string,message:string}))},['code','message'])}),
  User:object({id:uuid,name:string,email:string,role,active:boolean,createdAt:dateTime}),
  Session:object({user:ref('User'),csrfToken:string,demoPaymentsEnabled:boolean,cardPaymentsEnabled:boolean}),
  SavedAddress:object({...base,details:address}),
  ReturnRequest:object({...base,orderItemId:uuid,quantity:integer,reason:string,status:returnStatus,decisionNote:{...string,nullable:true}}),
  Address:address, Category:object({...base,...categoryInput}), Product:object({id:uuid,...publicProduct,stock:integer,category:ref('Category'),seller:{...object({id:uuid,name:string}),nullable:true}}), AdminProduct:object({...base,...productInput,stock:integer,category:ref('Category')},['id','sku','name','price','cost','categoryId','stock']),
  Item:object({...base,productId:uuid,cartId:uuid,quantity:integer,product:ref('Product')},['id','productId','cartId','quantity']),
  Cart:object({subtotal:integer,shipping:integer,items:array(ref('Item'))}),
  OrderItem:object({...base,productId:uuid,orderId:uuid,name:string,sku:string,categoryName:string,quantity:integer,unitPrice:integer,discount:integer,unitCost:integer},['id','productId','quantity','unitPrice','discount']),
  Order:object({...base,customerId:uuid,address,subtotal:integer,discount:integer,shipping:integer,tax:integer,total:integer,currency:{...string,example:'PHP'},status,items:array(ref('OrderItem')),payments:array(ref('Payment')),customer:ref('User')},['id','status','address','total','items','payments']),
  Payment:object({...base,orderId:uuid,amount:integer,method,status:paymentStatus,paidAt:{...dateTime,nullable:true},reference:{...string,nullable:true},refunds:array(ref('Refund'))},['id','amount','method','status']),
  Refund:object({...base,paymentId:uuid,amount:integer,merchandise:integer,shipping:integer,tax:integer,reason:string,status:enumOf('APPROVED'),refundedAt:dateTime,lines:array(object({...base,refundId:uuid,...refundLine}))}),
  Coupon:object({...base,...couponInput,used:integer}), Expense:object({...base,...expenseInput,actorId:uuid}),
  Movement:object({...base,productId:uuid,actorId:uuid,orderId:{...uuid,nullable:true},quantityDelta:integer,reason:string}),
  AuditLog:object({...base,actorId:uuid,action:string,entityType:string,entityId:uuid,timestamp:dateTime,metadata:{type:'object',nullable:true}}),
  Metrics:object(Object.fromEntries('orders grossSales discounts refundedMerchandise netMerchandiseRevenue cogs grossProfit shipping netShippingRevenue tax netTax cohortRefunds captures refunds netCashCollections expenses operatingProfitEstimate averageOrderValue'.split(' ').map(k=>[k,integer])))
};
const json=(schema:unknown)=>({content:{'application/json':{schema}}});
const header=(name:string,schema:unknown,required=true)=>({name,in:'header',required,schema});
const query=(name:string,schema:unknown)=>({name,in:'query',schema});
const list=[query('page',integer),query('limit',integer),query('search',string)];
const dateQuery=[query('from',{...string,format:'date'}),query('to',{...string,format:'date'}),query('grouping',enumOf('daily','weekly','monthly','yearly')),query('method',method),query('status',status)];
const paths:Record<string,Record<string,unknown>>={};
function add(verb:string,path:string,summary:string,data:unknown,options:{access?:string;body?:unknown;params?:unknown[];created?:boolean;csv?:boolean;replay?:boolean}={}){
  const access=options.access??'Public', mutation=verb!=='get';
  const params=[...(path.includes('{id}')?[{name:'id',in:'path',required:true,schema:uuid}]:[]),...(mutation&&access!=='Public'?[header('X-CSRF-Token',string)]:[]),...(options.params??[])];
  const success=options.csv?{description:'CSV values in integer centavos',content:{'text/csv':{schema:string}}}:{description:'Success',...json(object({data,meta:{type:'object',additionalProperties:true}},['data']))};
  (paths[path]??={})[verb]={summary,tags:[access],description:mutation?'Browser requests require the configured frontend Origin. Cookie-authenticated mutations require the CSRF token from /auth/me.':'Values representing money use integer centavos.',security:access==='Public'?[]:[{session:[]}],parameters:params,...(options.body?{requestBody:{required:true,...json(options.body)}}:{}),responses:{[options.created?'201':'200']:success,...(options.replay?{'200':success}:{}),...Object.fromEntries([400,401,403,404,409,422,429,503].map(code=>[String(code),{description:'Request failed',...json(ref('Error'))}]))}};
}
const nil={type:'object',nullable:true,example:null};
add('get','/health','Check database health',object({status:string}));
 add('post','/auth/register','Create a customer or seller account and start a session',ref('Session'),{body:object({name:string,email:string,password:string,role:enumOf('CUSTOMER','SELLER')},['name','email','password']),created:true});
 add('post','/auth/login','Sign in',ref('Session'),{body:object({email:string,password:string})});
 add('get','/auth/providers','List configured authentication, email and courier services',object({google:boolean,passwordRecovery:boolean,orderEmail:boolean,courier:boolean}));
add('post','/auth/google','Sign in with Google; role applies only to a new account',ref('Session'),{body:object({idToken:string,role:enumOf('CUSTOMER','SELLER')},['idToken'])});
add('post','/auth/link-google','Connect a matching Google account',nil,{access:'Signed in',body:object({idToken:string})});
add('post','/auth/forgot-password','Request a password reset email',nil,{body:object({email:string})});
add('post','/auth/reset-password','Reset password and revoke sessions',nil,{body:object({token:string,password:string})});
add('get','/auth/me','Read active session',ref('Session'),{access:'Signed in'});
add('post','/auth/logout','End session',nil,{access:'Signed in'});
add('patch','/auth/password','Change password and revoke sessions',nil,{access:'Signed in',body:object({currentPassword:string,password:string})});
add('get','/categories','List active categories',array(ref('Category')));
add('get','/products','Browse product catalog',array(ref('Product')),{params:[...list,query('categoryId',uuid),query('sellerId',uuid),query('sort',enumOf('newest','price_asc','price_desc'))]});
add('get','/products/{id}','Read product',ref('Product'));
add('get','/vouchers','Browse active seller vouchers',array(object({id:uuid,code:string,type:couponInput.type,value:integer,expiry:dateTime,seller:object({id:uuid,name:string})})),{params:[query('page',integer),query('limit',integer),query('sellerId',uuid)]});
add('get','/seller/vouchers','List my vouchers',array(ref('Coupon')),{access:'Seller',params:list});
add('post','/seller/vouchers','Create a voucher for my listings',ref('Coupon'),{access:'Seller',body:object(couponInput,['code','type','value','expiry']),created:true});
add('patch','/seller/vouchers/{id}','Edit or deactivate my voucher',ref('Coupon'),{access:'Seller',body:object(couponInput,[])});
const sellerShipping=object({shippingFee:{...integer,nullable:true,minimum:0,maximum:10000000,description:'Flat fee in centavos. Null uses the platform rate.'}});
add('get','/seller/shipping-settings','Read my shipping settings',sellerShipping,{access:'Seller'});
add('put','/seller/shipping-settings','Set my flat shipping fee',sellerShipping,{access:'Seller',body:sellerShipping});
const customer={access:'Customer'}, staff={access:'Staff or admin'}, admin={access:'Admin'};
const manualSale={customerId:uuid,address,lines:array(object({productId:uuid,quantity:integer}))};
const settingsBody=object({name:string,shippingFee:integer,taxBps:integer});
const anyRecord={type:'object',additionalProperties:true};
add('post','/admin/business/sales/quote','Review a manually recorded COD sale',anyRecord,{...staff,body:object(manualSale)});
add('post','/admin/business/sales','Record a pending COD sale',object({id:uuid,total:integer,status}),{...staff,body:object({...manualSale,quoteToken:string}),created:true,replay:true,params:[header('Idempotency-Key',string)]});
add('get','/admin/business/sales','List sales recorded in Operations',array(anyRecord),{...staff,params:list});
add('get','/admin/business/customers','List customer accounts',array(anyRecord),{...staff,params:[...list,query('active',boolean)]});
add('get','/admin/business/customers/{id}','Read customer spending and orders',anyRecord,{...admin,params:list});
add('patch','/admin/business/customers/{id}/status','Enable or disable a customer account',nil,{...admin,body:object({active:boolean})});
add('get','/admin/business/transactions','List payment transactions and refund totals',array(anyRecord),{...admin,params:[...list,query('method',method),query('status',paymentStatus),query('captured',boolean)]});
add('get','/admin/business/refunds','List refund history',array(anyRecord),{...admin,params:list});
add('get','/admin/business/settings','Read checkout settings',settingsBody,admin);
add('put','/admin/business/settings','Update checkout settings',settingsBody,{...admin,body:settingsBody});
add('get','/admin/reports/comparison','Compare to the previous equal-length period',anyRecord,{...admin,params:dateQuery});
add('get','/admin/reports/inventory','Current inventory quantity and cost',array(anyRecord),{...admin,params:[query('format',enumOf('json','csv'))]});
add('get','/cart','Read cart',ref('Cart'),customer);
add('post','/cart/items','Add quantity to cart',ref('Item'),{...customer,created:true,body:object({productId:uuid,quantity:integer})});
add('patch','/cart/items/{id}','Set cart quantity',ref('Item'),{...customer,body:object({quantity:integer})});
add('delete','/cart/items/{id}','Remove cart line',nil,customer);
add('get','/addresses','List saved addresses',array(ref('SavedAddress')),customer);
add('post','/addresses','Save an address',ref('SavedAddress'),{...customer,created:true,body:address});
add('patch','/addresses/{id}','Replace a saved address',ref('SavedAddress'),{...customer,body:address});
add('delete','/addresses/{id}','Remove a saved address',nil,customer);
add('post','/checkout/quote','Get a server-priced checkout quote',object({subtotal:integer,discount:integer,shipping:integer,tax:integer,total:integer,currency:string,quoteToken:string}),{...customer,body:object({address,method,couponCode:string},['address','method'])});
add('post','/checkout','Reserve stock and place order using a current quote',ref('Order'),{...customer,created:true,replay:true,params:[header('Idempotency-Key',string)],body:object({address,method,couponCode:string,quoteToken:string},['address','method','quoteToken'])});
add('get','/orders','List own orders',array(ref('Order')),{...customer,params:[...list,query('status',status)]});
add('get','/orders/{id}','Read own order',ref('Order'),customer);
add('post','/orders/{id}/cancel','Cancel eligible unpaid order',ref('Order'),customer);
add('post','/orders/{id}/returns','Request a return for a delivered order line',ref('ReturnRequest'),{...customer,created:true,body:object({orderItemId:uuid,quantity:integer,reason:string})});
for(const [path,response,body,required,access,params] of [
  ['products','AdminProduct',productInput,['name','sku','price','cost','categoryId'],staff,[query('categoryId',uuid),query('active',boolean),query('lowStock',boolean)]],
  ['categories','Category',categoryInput,['name'],staff,[query('active',boolean)]],
  ['coupons','Coupon',couponInput,['code','type','value','expiry'],admin,[query('active',boolean)]],
  ['expenses','Expense',expenseInput,Object.keys(expenseInput),staff,[]]
] as const){
  const root=`/admin/${path}`;
  add('get',root,`List ${path}`,array(ref(response)),{...access,params:[...list,...params]});
  add('post',root,`Create ${response}`,ref(response),{...access,created:true,body:object(path==='products'?{...body,openingStock:{...integer,minimum:0,maximum:100000}}:body,[...required])});
  add('patch',`${root}/{id}`,`Update ${response}`,ref(response),{...access,body:object(body,[])});
  add('delete',`${root}/{id}`,`${path==='expenses'?'Void':'Archive'} ${response}`,ref(response),access);
}
add('get','/admin/orders','Review fulfillment and payments',array(ref('Order')),{...staff,params:[...list,query('status',status),query('method',method),query('paymentStatus',paymentStatus)]});
add('patch','/admin/orders/{id}/status','Advance fulfillment or cancel',ref('Order'),{...staff,body:object({status})});
add('post','/admin/orders/{id}/confirm-payment','Confirm collected COD after delivery',ref('Payment'),staff);
add('get','/admin/inventory/movements','List stock ledger entries',array(ref('Movement')),{...staff,params:[...list,query('productId',uuid)]});
add('post','/admin/inventory/adjustments','Adjust stock with a reason',ref('Movement'),{...staff,created:true,body:object({productId:uuid,quantityDelta:integer,reason:string})});
add('get','/admin/users','List users and sign-in status',array({allOf:[ref('User'),object({signedIn:boolean})]}),{...admin,params:[...list,query('role',role),query('signedIn',boolean)]});
add('patch','/admin/users/{id}','Edit another account name and status',ref('User'),{access:'Super Admin',body:object({name:string,active:boolean})});
add('patch','/admin/users/{id}/role','Change another user role',ref('User'),{...admin,body:object({role})});
add('get','/admin/returns','List return requests for review',array(ref('ReturnRequest')),{...admin,params:[...list,query('status',returnStatus)]});
add('patch','/admin/returns/{id}','Approve or reject a return request',ref('ReturnRequest'),{...admin,body:object({status:enumOf('APPROVED','REJECTED'),decisionNote:string})});
add('post','/admin/payments/{id}/refunds','Approve refund allocation or accept return; automatic card refunds require Idempotency-Key',ref('Refund'),{...admin,created:true,params:[header('Idempotency-Key',string,false)],body:object(refundInput,['reason'])});
add('get','/admin/audit-logs','List audited actions',array(ref('AuditLog')),{...admin,params:list});
const performance={name:string,units:integer,netMerchandiseRevenue:integer,cogs:integer};
const reportSchemas={summary:{allOf:[ref('Metrics'),object({lowStock:integer,placedOrders:integer})]},revenue:array({allOf:[ref('Metrics'),object({period:string})]}),products:array(object({...performance,sku:string})),categories:array(object(performance)),payments:array(object({method,captures:integer,refunds:integer,netCashCollections:integer})),expenses:array(object({category:string,amount:integer})),orders:array(object({status,orders:integer}))};
for(const [name,schema] of Object.entries(reportSchemas)) add('get',`/admin/reports/${name}`,`Report: ${name}`,schema,{...admin,params:dateQuery});
add('get','/admin/reports/export','Download filtered report',string,{...admin,params:[...dateQuery,query('report',enumOf(...Object.keys(reportSchemas)))],csv:true});
export const openapi={openapi:'3.0.3',info:{title:'E-Commerce Revenue System',version:'1.0.0'},servers:[{url:'/api/v1'}],paths,components:{schemas,securitySchemes:{session:{type:'apiKey',in:'cookie',name:'erd',description:'Set by login; named __Host-erd in production. Use X-CSRF-Token for mutations.'}}}};

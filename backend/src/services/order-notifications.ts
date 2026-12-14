import type {Prisma,Role} from '@prisma/client';

// The existing audience flag also keeps internal notifications out of the customer delivery queue.
export const operationsPrefix='[Operations] ';
export const roleInbox=(role:Role)=>role==='SELLER'?{forSeller:true,NOT:{title:{startsWith:operationsPrefix}}}:role==='CUSTOMER'?{forSeller:false}:{forSeller:true,title:{startsWith:operationsPrefix}};

export async function notifyOrder(tx:Prisma.TransactionClient,orderId:string,topics:{customer?:string;seller?:string;operations?:string}){
  const order=await tx.order.findUniqueOrThrow({where:{id:orderId},select:{customerId:true,...(topics.seller?{items:{select:{sellerSnapshotId:true}}}:{})}});
  const rows:Prisma.NotificationCreateManyInput[]=[];
  if(topics.customer)rows.push({userId:order.customerId,orderId,title:topics.customer});
  if(topics.seller){
    const ids=[...new Set(order.items?.flatMap(i=>i.sellerSnapshotId?[i.sellerSnapshotId]:[])??[])];
    const sellers=ids.length?await tx.user.findMany({where:{id:{in:ids},role:'SELLER',active:true},select:{id:true}}):[];
    for(const seller of sellers)rows.push({userId:seller.id,orderId,title:topics.seller,forSeller:true});
  }
  if(topics.operations){
    const recipients=await tx.user.findMany({where:{active:true,role:{in:['STAFF','ADMIN','SUPER_ADMIN']}},select:{id:true}});
    for(const user of recipients)rows.push({userId:user.id,orderId,title:operationsPrefix+topics.operations,forSeller:true});
  }
  if(rows.length)await tx.notification.createMany({data:rows});
}

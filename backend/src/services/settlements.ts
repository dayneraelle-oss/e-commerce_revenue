import {type Prisma} from '@prisma/client';
import {audit,conflict,db,missing,serial} from '../core';

export async function sellerBalance(tx:Prisma.TransactionClient,sellerId:string){
  // Round commission once per line, after discounts and merchandise refunds.
  const [sales]=await tx.$queryRaw<{merchandise:bigint;commission:bigint;released:bigint}[]>`
    SELECT COALESCE(SUM(net),0)::bigint AS merchandise,
           COALESCE(SUM((net*bps+5000)/10000),0)::bigint AS commission,
           COALESCE(SUM(net-(net*bps+5000)/10000) FILTER (WHERE reconciled),0)::bigint AS released
    FROM (
      SELECT (i.quantity::bigint*i."unitPrice"-i.discount-COALESCE((SELECT SUM(r.amount) FROM "RefundLine" r WHERE r."orderItemId"=i.id),0)) AS net,
             i."sellerCommissionBps" AS bps,
             EXISTS (SELECT 1 FROM "Payment" p JOIN "CodRemittance" r ON r."paymentId"=p.id
                     WHERE p."orderId"=o.id AND p."paidAt" IS NOT NULL AND p.method='COD'
                       AND r.received>0 AND r.received::bigint+r.fee=p.amount) AS reconciled
      FROM "OrderItem" i JOIN "Order" o ON o.id=i."orderId"
      WHERE i."sellerSnapshotId"=${sellerId}::uuid AND o.status='DELIVERED'
        AND EXISTS (SELECT 1 FROM "Payment" p WHERE p."orderId"=o.id AND p."paidAt" IS NOT NULL AND p.method IN ('CARD_ONLINE','COD'))
    ) AS lines`;
  const [payments]=await tx.$queryRaw<{total:bigint}[]>`SELECT COALESCE(SUM(amount),0)::bigint AS total FROM "SellerPayout" WHERE "sellerId"=${sellerId}::uuid`;
  const earned=sales.merchandise-sales.commission;
  const amounts=[sales.merchandise,sales.commission,payments.total,earned-payments.total,earned,sales.released,earned-sales.released,sales.released-payments.total].map(Number);
  if(amounts.some(amount=>!Number.isSafeInteger(amount))) throw new Error('Seller balance exceeds reporting range');
  const [netMerchandise,commission,paid,balance,earnedNet,reconciledNet,pending,available]=amounts;
  return {netMerchandise,commission,paid,balance,earned:earnedNet,reconciled:reconciledNet,pending,available};
}

export async function recordSellerPayout(sellerId:string,operatorId:string,amount:number,reference:string){
  return serial(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${sellerId}::uuid FOR UPDATE`;
    const existing=await tx.sellerPayout.findUnique({where:{reference}});
    if(existing){if(existing.sellerId!==sellerId||existing.amount!==amount) conflict('Transfer reference was used for a different payout');return existing;}
    const seller=await tx.user.findUnique({where:{id:sellerId},select:{role:true}});
    if(!seller||seller.role!=='SELLER'&&!await tx.orderItem.findFirst({where:{sellerSnapshotId:sellerId},select:{id:true}})) missing();
    if(amount>(await sellerBalance(tx,sellerId)).available) conflict('Payout exceeds the balance released by matched COD remittances');
    const payout=await tx.sellerPayout.create({data:{sellerId,amount,reference}});
    await audit(tx,operatorId,'SELLER_PAYOUT_RECORDED','SellerPayout',payout.id,{sellerId,amount,reference});
    return payout;
  });
}

export async function sellerSettlement(sellerId:string,skip:number,take:number){
  return db.$transaction(async tx=>{
    const where={sellerId};
    const balance=await sellerBalance(tx,sellerId);
    const payouts=await tx.sellerPayout.findMany({where,skip,take,orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,amount:true,reference:true,createdAt:true,reconciledAt:true}});
    return {data:{balance,payouts},total:await tx.sellerPayout.count({where})};
  },{isolationLevel:'RepeatableRead'});
}

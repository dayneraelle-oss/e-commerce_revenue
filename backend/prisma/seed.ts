import {hash} from 'bcryptjs';
import {db,serial} from '../src/core';
import {capture,checkout,refund,transition} from '../src/services/commerce';
import type {Role} from '@prisma/client';

async function account(email:string,password:string,name:string,role:Role){
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10||Buffer.byteLength(password)>72) throw new Error('Provide a valid email and a password between 10 characters and 72 bytes');
  const user=await db.user.upsert({where:{email},update:{},create:{email,passwordHash:await hash(password,12),name,role}});
  if(user.role!==role || !user.active) throw new Error('Seed email belongs to an account with a different role or is disabled; choose another email');
  return user;
}
async function seed(){
  const demo=process.env.SEED_DEMO==='true';
  if(demo){
    const host=new URL(process.env.DATABASE_URL??'postgresql://invalid').hostname;
    if(process.env.NODE_ENV==='production'||!['localhost','127.0.0.1','[::1]'].includes(host)){
      throw new Error('Sample data can only be seeded on a disposable local PostgreSQL database in a non-production environment');
    }
  }
  const email=process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase(),password=process.env.SEED_ADMIN_PASSWORD;
  if(!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD before seeding');
  const bootstrapRole=process.env.SEED_ADMIN_ROLE??'ADMIN';
  if(bootstrapRole!=='ADMIN'&&bootstrapRole!=='SUPER_ADMIN') throw new Error('SEED_ADMIN_ROLE must be ADMIN or SUPER_ADMIN');
  const admin=await account(email,password,'Store administrator',bootstrapRole);
  if(!demo){console.log('Administrator ready; sample data seeding disabled.');return;}
  const demoPassword='Local-demo-only-123!';
  await account('staff@example.test',demoPassword,'Demo Staff','STAFF');
  const customer=await account('customer@example.test',demoPassword,'Demo Customer','CUSTOMER');
  const customer2=await account('shopper@example.test',demoPassword,'Demo Shopper','CUSTOMER');
  const seller=await account('seller@example.test',demoPassword,'Demo Seller','SELLER');
  const sets=[['Home','Ceramic Mug','Tea Towel','Storage Basket','Glass Tumbler'],['Desk','Notebook','Desk Mat','Pen Set','Cable Organizer'],['Travel','Canvas Tote','Packing Cube','Water Bottle','Luggage Tag']];
  const products=[];
  for(const [categoryName,...names] of sets){
    const category=await db.category.upsert({where:{name:categoryName},create:{name:categoryName},update:{}});
    for(const [i,name] of names.entries()){
      const sku=`DEMO-${categoryName.toUpperCase()}-${i+1}`;
      const p=await serial(async tx=>{
        const prior=await tx.product.findUnique({where:{sku}});if(prior) return prior;
        const stock=i===3?4:25;
        return tx.product.create({data:{sku,name,categoryId:category.id,price:50000+i*7500,cost:30000+i*3500,stock,description:`${name} from our everyday ${categoryName.toLowerCase()} collection.`,movements:{create:{actorId:admin.id,quantityDelta:stock,reason:'DEMO_OPENING_STOCK'}}}});
      });products.push(p);
    }
  }
  const sellerSku='DEMO-SELLER-TOTE';
  const category=await db.category.findUniqueOrThrow({where:{name:'Travel'}});
  await db.product.upsert({where:{sku:sellerSku},update:{},create:{sku:sellerSku,name:'Seller Canvas Bag',description:'A reusable canvas bag from the demo seller.',categoryId:category.id,sellerId:seller.id,price:62000,cost:35000,stock:8,movements:{create:{actorId:seller.id,quantityDelta:8,reason:'DEMO_OPENING_STOCK'}}}});
  const expiry=new Date(Date.now()+365*86400000);
  await db.coupon.upsert({where:{code:'WELCOME10'},update:{},create:{code:'WELCOME10',type:'PERCENT',value:10,expiry,usageLimit:100}});
  await db.coupon.upsert({where:{code:'SAVE100'},update:{},create:{code:'SAVE100',type:'FIXED',value:10000,expiry}});
  const expenseId='22222222-1111-4444-8888-000000000001';
  await db.expense.upsert({where:{id:expenseId},update:{},create:{id:expenseId,incurredAt:new Date(),category:'Supplies',amount:10000,description:'Demo packing supplies',actorId:admin.id}});
  const address={recipient:'Demo Customer',street:'1 Sample Street',city:'Quezon City',province:'Metro Manila',postalCode:'1100',phone:'09170000000'};
  for(const [i,target] of ['DELIVERED','PROCESSING','PENDING','CANCELLED'].entries()){
    const customerId=i===2?customer2.id:customer.id, checkoutKey=`demo-order-${i+1}`;
    const seen=await db.order.findUnique({where:{customerId_checkoutKey:{customerId,checkoutKey}}});
    if(seen) continue;
    const cart=await db.cart.upsert({where:{userId:customerId},update:{},create:{userId:customerId}});
    if(await db.cartItem.count({where:{cartId:cart.id}})) throw new Error('Empty the demo account cart before creating missing seed orders');
    await db.cartItem.create({data:{cartId:cart.id,productId:products[i].id,quantity:i===0?2:1}});
    const {order:o}=await checkout(customerId,checkoutKey,{address,method:'COD',couponCode:i===0?'SAVE100':undefined});
    if(target==='CANCELLED'){await transition(o.id,customerId,'CANCELLED',true);continue;}
    if(target==='PENDING') continue;
    await transition(o.id,admin.id,'CONFIRMED');await transition(o.id,admin.id,'PROCESSING');
    if(target==='DELIVERED'){
      await transition(o.id,admin.id,'SHIPPED');await transition(o.id,admin.id,'DELIVERED');
      const p=await capture(o.id,admin.id,'COD');
      await refund(p.id,admin.id,{reason:'Demo resalable return',lines:[{orderItemId:o.items[0].id,amount:45000,resalableQuantity:1}],shipping:0,tax:0,physicalReturnAccepted:true});
    }
  }
  console.log('Administrator and local demo records ready.');
}
seed().catch(error=>{console.error('Seed failed:',error instanceof Error?error.message:'unknown error');process.exitCode=1;}).finally(()=>db.$disconnect());

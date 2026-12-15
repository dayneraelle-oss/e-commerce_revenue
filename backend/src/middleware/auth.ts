import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {compare, hash} from 'bcryptjs';
import {Router, type Request, type Response, type RequestHandler} from 'express';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {audit, db, person, Problem, serial, demoEnabled} from '../core';
import type {Role} from '@prisma/client';
import {cardEnabled} from '../services/provider-config';
import {digestResetToken,recoveryConfigured,sendPasswordReset} from '../services/password-recovery';
import {firebaseGoogleEnabled,verifyGoogleLogin} from '../services/firebase-google';
import {emailConfigured} from '../services/email';
import {authenticatorCounter,authenticatorSecret,hashRecoveryCode,mfaRecoveryCodes,sealSecret,unsealSecret} from '../services/admin-mfa';

type Identity = {id:string;email:string;name:string;role:Role;active:boolean;createdAt:Date};
declare global { namespace Express { interface Request { identity?: Identity; sessionId?: string; sessionToken?: string; mfaVerified?: boolean } } }
const ttl = 8*60*60*1000;
const secure = () => process.env.NODE_ENV==='production';
const cookieName = () => secure() ? '__Host-erd' : 'erd';
const cookie = () => ({httpOnly:true,secure:secure(),sameSite:'lax' as const,path:'/'});
const digest = (s:string) => createHash('sha256').update(s).digest('hex');
export function sessionSecret(){
  const secret=process.env.SESSION_SECRET;
  if(!secret || secret.length<32) throw new Error('SESSION_SECRET must have at least 32 characters');
  return secret;
}
const csrf = (s:string) => createHmac('sha256',sessionSecret()).update(s).digest('hex');
const password=z.string().min(10).max(72).refine(v=>Buffer.byteLength(v,'utf8')<=72,'Password exceeds 72 UTF-8 bytes');
const email=z.string().trim().email().max(254).transform(v=>v.toLowerCase());
const loginPassword=z.string().min(1).max(72).refine(v=>Buffer.byteLength(v)<=72);
const dummy=hash('not-a-valid-account-password',12);

const staffRole=(role:Role)=>role==='STAFF'||role==='ADMIN'||role==='SUPER_ADMIN';
const requireStaffMfa=()=>process.env.ADMIN_MFA_REQUIRED==='true';
const mfaKey=()=>process.env.MFA_ENCRYPTION_KEY?.trim()||sessionSecret();
const mfaCode=z.string().trim().toLowerCase().regex(/^(?:\d{6}|[a-f0-9]{24})$/);
async function newSession(res:Response,user:Identity,mfaVerified=false){
  const token=randomBytes(32).toString('hex');
  await db.session.create({data:{userId:user.id,tokenHash:digest(token),expiresAt:new Date(Date.now()+ttl),mfaVerified}});
  res.cookie(cookieName(),token,{...cookie(),maxAge:ttl});
  return {user,csrfToken:csrf(token),demoPaymentsEnabled:demoEnabled(),cardPaymentsEnabled:cardEnabled()};
}
export const loadSession:RequestHandler=async(req,_res,next)=>{
  const token=req.cookies[cookieName()];
  if(typeof token==='string' && /^[a-f0-9]{64}$/.test(token)){
    const session=await db.session.findUnique({where:{tokenHash:digest(token)},include:{user:{select:{...person,mfa:{select:{userId:true}}}}}});
    if(session?.user.active && session.expiresAt.getTime()>Date.now()&&(!session.user.mfa||session.mfaVerified)){
        const {mfa,...identity}=session.user;
        req.identity=identity;req.sessionId=session.id;req.sessionToken=token;req.mfaVerified=session.mfaVerified;
    }
  }
  next();
};
export const protectStaffOperations:RequestHandler=(req,_res,next)=>{
  if(req.identity&&staffRole(req.identity.role)&&requireStaffMfa()&&!req.mfaVerified)throw new Problem(403,'MFA_SETUP_REQUIRED','Set up two-step verification in Profile before using Operations.');
  next();
};
export const isAdminRole=(role?:Role)=>role==='ADMIN'||role==='SUPER_ADMIN';
export const guard=(...roles:Role[]):RequestHandler=>(req,_res,next)=>{
  if(!req.identity) throw new Problem(401,'UNAUTHENTICATED','Sign in to continue');
  if(roles.length && !roles.includes(req.identity.role) && !(req.identity.role==='SUPER_ADMIN'&&roles.includes('ADMIN'))) throw new Problem(403,'FORBIDDEN','Permission denied');
  next();
};
export const actor=(req:Request)=>req.identity!.id;
export const protect=(origin:string):RequestHandler=>(req,_res,next)=>{
  if(['GET','HEAD','OPTIONS'].includes(req.method)) return next();
  if(req.get('origin')!==origin) throw new Problem(403,'ORIGIN','Request origin is not allowed');
  const anonymousEntry=req.method==='POST' && ['/auth/login','/auth/google','/auth/register','/auth/forgot-password','/auth/reset-password'].includes(req.path);
  if(req.sessionToken && !anonymousEntry){
    const supplied=req.get('x-csrf-token')??'';
    if(!/^[a-f0-9]{64}$/.test(supplied) || !timingSafeEqual(Buffer.from(supplied),Buffer.from(csrf(req.sessionToken)))) throw new Problem(403,'CSRF','Invalid security token; reload and retry');
  }
  next();
};
export const auth=Router();
auth.use(['/login','/google','/link-google','/register','/password','/mfa'],rateLimit({windowMs:15*60_000,limit:30,standardHeaders:'draft-8',legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:{code:'RATE_LIMIT',message:'Too many attempts. Try again later.'}})}));
auth.use(['/forgot-password','/reset-password'],rateLimit({windowMs:15*60_000,limit:10,standardHeaders:'draft-8',legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:{code:'RATE_LIMIT',message:'Too many attempts. Try again later.'}})}));
const signupRole=z.enum(['CUSTOMER','SELLER']).default('CUSTOMER');
auth.post('/register',async(req,res)=>{
  const input=z.object({name:z.string().trim().min(1).max(200),email,password,role:signupRole}).strict().parse(req.body);
  const user=await db.user.create({data:{name:input.name,email:input.email,passwordHash:await hash(input.password,12),role:input.role},select:person});
  if(req.sessionId) await db.session.deleteMany({where:{id:req.sessionId}});
  res.status(201).json({data:await newSession(res,user)});
});
auth.post('/login',async(req,res)=>{
  const body=z.object({email,password:loginPassword,mfaCode:mfaCode.optional()}).strict().parse(req.body);
  const user=await db.user.findUnique({where:{email:body.email},select:{...person,passwordHash:true}});
  if(!await compare(body.password,user?.passwordHash??await dummy) || !user?.active || !user.passwordHash) throw new Problem(401,'INVALID_LOGIN','Invalid email or password');
  const mfa=await db.adminMfa.findUnique({where:{userId:user.id}});
  if(mfa){
    if(!body.mfaCode)throw new Problem(401,'MFA_REQUIRED','Enter your authenticator code or a recovery code.');
    const code=body.mfaCode;
    const accepted=await serial(async tx=>{
      const current=await tx.adminMfa.findUnique({where:{userId:user.id}});
      if(!current)return false;
      if(code.length===24){
        const recoveryHash=hashRecoveryCode(code);
        if(!current.recoveryHashes.includes(recoveryHash))return false;
        await tx.adminMfa.update({where:{userId:user.id},data:{recoveryHashes:current.recoveryHashes.filter(item=>item!==recoveryHash)}});
        return true;
      }
      const secret=unsealSecret(mfaKey(),user.id,current.encryptedSecret);
      const counter=secret?authenticatorCounter(secret,code):null;
      if(counter===null||counter<=current.lastCounter)return false;
      await tx.adminMfa.update({where:{userId:user.id},data:{lastCounter:counter}});
      return true;
    });
    if(!accepted)throw new Problem(401,'INVALID_MFA','That code is invalid or already used. Try a fresh code.');
  }
  if(req.sessionId) await db.session.deleteMany({where:{id:req.sessionId}});
  const {passwordHash,...safe}=user;
  res.json({data:await newSession(res,safe,!!mfa)});
});
auth.get('/mfa',guard('STAFF','ADMIN'),async(req,res)=>{
  const row=await db.user.findUniqueOrThrow({where:{id:actor(req)},select:{passwordHash:true,mfa:{select:{recoveryHashes:true}}}});
  res.json({data:{enabled:!!row.mfa,canEnroll:!!row.passwordHash,required:requireStaffMfa(),recoveryCodesRemaining:row.mfa?.recoveryHashes.length??0}});
});
auth.post('/mfa/setup',guard('STAFF','ADMIN'),async(req,res)=>{
  const userId=actor(req),{currentPassword}=z.object({currentPassword:loginPassword}).strict().parse(req.body);
  const row=await db.user.findUniqueOrThrow({where:{id:userId},select:{passwordHash:true,mfa:{select:{userId:true}}}});
  if(row.mfa)throw new Problem(409,'MFA_ENABLED','Two-step verification is already enabled.');
  if(!row.passwordHash||!await compare(currentPassword,row.passwordHash))throw new Problem(401,'INVALID_PASSWORD','Enter your current store password.');
  const secret=authenticatorSecret(),expires=Date.now()+10*60_000;
  const ticket=sealSecret(mfaKey(),`setup:${req.sessionId}`,JSON.stringify({secret,expires}));
  res.json({data:{secret,ticket}});
});
auth.post('/mfa/confirm',guard('STAFF','ADMIN'),async(req,res)=>{
  const userId=actor(req),{ticket,code}=z.object({ticket:z.string().min(1).max(512),code:z.string().regex(/^\d{6}$/)}).strict().parse(req.body);
  const value=unsealSecret(mfaKey(),`setup:${req.sessionId}`,ticket);
  if(!value)throw new Problem(400,'INVALID_MFA_SETUP','Restart two-step verification setup.');
  const {secret,expires}=JSON.parse(value) as {secret:string;expires:number};
  const counter=authenticatorCounter(secret,code);
  if(expires<=Date.now()||counter===null)throw new Problem(400,'INVALID_MFA_SETUP','Use a fresh authenticator code or restart setup if it expired.');
  const recoveryCodes=mfaRecoveryCodes();
  await db.$transaction(async tx=>{
    await tx.adminMfa.create({data:{userId,encryptedSecret:sealSecret(mfaKey(),userId,secret),lastCounter:counter,recoveryHashes:recoveryCodes.map(hashRecoveryCode)}});
    await tx.session.deleteMany({where:{userId}});
    await audit(tx,userId,'MFA_ENABLED','User',userId);
  });
  res.clearCookie(cookieName(),cookie()).json({data:{recoveryCodes}});
});
const googleBody=z.object({idToken:z.string().min(1).max(12000)}).strict();
auth.get('/providers',(_req,res)=>res.json({data:{google:firebaseGoogleEnabled(),passwordRecovery:recoveryConfigured(),orderEmail:emailConfigured('order'),courier:!!(process.env.COD_COURIER_URL?.trim()&&process.env.COD_COURIER_TOKEN?.trim())}}));
auth.post('/google',async(req,res)=>{
  const {idToken,role}=googleBody.extend({role:signupRole.optional()}).parse(req.body);
  const {uid,email,name}=await verifyGoogleLogin(idToken);
  const user=await serial(async tx=>{
    const linked=await tx.user.findUnique({where:{firebaseGoogleUid:uid},select:person});
    if(linked){
      if(!linked.active) throw new Problem(401,'INVALID_GOOGLE_LOGIN','Google sign-in is not available for this account.');
      if(role&&linked.role!==role) throw new Problem(409,'GOOGLE_SIGNUP_ROLE_CONFLICT',`This Google account is already linked to a different ShopEase account type. Choose a different Google account to register as a ${role==='SELLER'?'seller':'customer'}, or sign in to use your existing account.`);
      if(await tx.adminMfa.findUnique({where:{userId:linked.id},select:{userId:true}}))throw new Problem(403,'USE_MFA_PASSWORD','Sign in with your store password and two-step verification.');
      return linked;
    }
    if(await tx.user.findUnique({where:{email},select:{id:true}})) throw new Problem(409,'GOOGLE_LINK_REQUIRED','Sign in with your existing password, then connect Google in Profile.');
    return tx.user.create({data:{email,name,firebaseGoogleUid:uid,role:role??'CUSTOMER'},select:person});
  });
  if(req.sessionId) await db.session.deleteMany({where:{id:req.sessionId}});
  res.json({data:await newSession(res,user)});
});
auth.post('/link-google',guard(),async(req,res)=>{
  const {uid,email}=await verifyGoogleLogin(googleBody.parse(req.body).idToken);
  await serial(async tx=>{
    const user=await tx.user.findUniqueOrThrow({where:{id:actor(req)},select:{active:true,email:true,firebaseGoogleUid:true}});
    if(!user.active||email!==user.email) throw new Problem(409,'GOOGLE_EMAIL_MISMATCH','Choose the Google account with the same email as your store account.');
    if(user.firebaseGoogleUid&&user.firebaseGoogleUid!==uid) throw new Problem(409,'GOOGLE_ALREADY_LINKED','This store account is already connected to Google.');
    await tx.user.update({where:{id:actor(req)},data:{firebaseGoogleUid:uid}});
  });
  res.json({data:null});
});
function currentSession(req:Request){
  return req.identity&&req.sessionToken?{user:req.identity,csrfToken:csrf(req.sessionToken),demoPaymentsEnabled:demoEnabled(),cardPaymentsEnabled:cardEnabled()}:null;
}
auth.get('/session',(req,res)=>res.json({data:currentSession(req)}));
auth.get('/me',guard(),(req,res)=>res.json({data:currentSession(req)}));
auth.get('/order-alerts',guard('CUSTOMER'),async(req,res)=>{
  const settings=await db.user.findUniqueOrThrow({where:{id:actor(req)},select:{orderSmsOptIn:true}});
  res.json({data:{...settings,emailAvailable:emailConfigured('order'),smsAvailable:!!(process.env.TWILIO_ACCOUNT_SID?.trim()&&process.env.TWILIO_AUTH_TOKEN?.trim()&&process.env.TWILIO_FROM?.trim())}});
});
auth.patch('/order-alerts',guard('CUSTOMER'),async(req,res)=>{
  const data=z.object({orderSmsOptIn:z.boolean()}).strict().parse(req.body);
  res.json({data:await db.user.update({where:{id:actor(req)},data,select:{orderSmsOptIn:true}})});
});
auth.post('/logout',guard(),async(req,res)=>{
  await db.session.deleteMany({where:{id:req.sessionId}});
  res.clearCookie(cookieName(),cookie()).json({data:null});
});
auth.post('/forgot-password',(req,res)=>{
  if(!recoveryConfigured()) throw new Problem(503,'RECOVERY_UNAVAILABLE','Password recovery email is not configured. Contact the store operator.');
  const input=z.object({email}).strict().parse(req.body);
  res.json({data:null});
  void sendPasswordReset(input.email,process.env.FRONTEND_ORIGIN??'http://localhost:5173').catch(()=>console.error('Password recovery delivery failed'));
});
auth.post('/reset-password',async(req,res)=>{
  const input=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password}).strict().parse(req.body);
  const resetTokenHash=digestResetToken(input.token);
  const valid=()=>({active:true,resetTokenHash,resetExpiresAt:{gt:new Date()}});
  const invalid=()=>new Problem(400,'INVALID_RESET','This reset link is invalid or expired. Request a new one.');
  const user=await db.user.findFirst({where:valid(),select:{id:true}});
  if(!user) throw invalid();
  const passwordHash=await hash(input.password,12);
  await db.$transaction(async tx=>{
    const result=await tx.user.updateMany({where:{id:user.id,...valid()},data:{passwordHash,resetTokenHash:null,resetExpiresAt:null}});
    if(!result.count) throw invalid();
    await tx.session.deleteMany({where:{userId:user.id}});
  });
  res.clearCookie(cookieName(),cookie()).json({data:null});
});
auth.patch('/password',guard(),async(req,res)=>{
  const body=z.object({currentPassword:loginPassword,password}).strict().parse(req.body);
  const user=await db.user.findUniqueOrThrow({where:{id:actor(req)}});
  if(!user.passwordHash) throw new Problem(400,'GOOGLE_ONLY_ACCOUNT','This account signs in with Google. Manage its password through Google.');
  if(!await compare(body.currentPassword,user.passwordHash)) throw new Problem(400,'INVALID_PASSWORD','Current password is incorrect');
  const passwordHash=await hash(body.password,12);
  await db.$transaction(async tx=>{
    const updated=await tx.user.updateMany({where:{id:user.id,passwordHash:user.passwordHash},data:{passwordHash,resetTokenHash:null,resetExpiresAt:null}});
    if(!updated.count) throw new Problem(409,'CONFLICT','Password already changed');
    await tx.session.deleteMany({where:{userId:user.id}});
  });
  res.clearCookie(cookieName(),cookie()).json({data:null});
});

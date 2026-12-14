import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import swagger from 'swagger-ui-express';
import {rateLimit} from 'express-rate-limit';
import {Prisma} from '@prisma/client';
import {ZodError} from 'zod';
import {db,Problem} from './core';
import {auth,guard,loadSession,protect,protectStaffOperations,sessionSecret} from './middleware/auth';
import {admin} from './routes/admin';
import {shop} from './routes/shop';
import {reportRoutes} from './routes/reports';
import {openapi} from './openapi';
import {validatePricing} from './services/commerce';
import {seller} from './routes/seller';
import {notifications} from './routes/notifications';
import {verifications} from './routes/verifications';
import {monitorAuthorized,operationsHealth} from './services/operations-health';

export function createApp(){
  sessionSecret();
  validatePricing();
  const origin=process.env.FRONTEND_ORIGIN??'http://localhost:5173';
  if(new URL(origin).origin!==origin) throw new Error('FRONTEND_ORIGIN must be an exact origin');
  const app=express();
  app.disable('x-powered-by');
  if(process.env.TRUST_PROXY_HOPS) app.set('trust proxy',Number(process.env.TRUST_PROXY_HOPS));
  app.use(helmet());
  app.use(cors({origin:(requested,cb)=>cb(null,requested===origin),credentials:true,allowedHeaders:['Content-Type','X-CSRF-Token','Idempotency-Key'],methods:['GET','POST','PUT','PATCH','DELETE','OPTIONS']}),express.json({limit:'32kb'}),cookieParser());
  const api=express.Router();
  app.use('/api/v1',api);
  api.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  api.get('/health',async(_req,res)=>{try{await db.$queryRaw`SELECT 1`;res.json({data:{status:'ok'}});}catch{res.status(503).json({error:{code:'UNAVAILABLE',message:'Database unavailable'}});}});
  api.get('/health/operations',rateLimit({windowMs:60_000,limit:30,standardHeaders:'draft-8',legacyHeaders:false}),async(req,res)=>{
    if(!monitorAuthorized(req.get('authorization'))){res.status(404).json({error:{code:'NOT_FOUND',message:'Resource not found'}});return;}
    const data=await operationsHealth();res.status(Object.values(data).some(Boolean)?503:200).json({data});
  });
  if(process.env.NODE_ENV!=='production'){
    api.get('/openapi.json',(_req,res)=>res.json(openapi));
    api.use('/docs',swagger.serve,swagger.setup(openapi,{swaggerOptions:{persistAuthorization:false}}));
  }
  api.use(rateLimit({windowMs:60_000,limit:300,standardHeaders:'draft-8',legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:{code:'RATE_LIMIT',message:'Too many requests. Try again later.'}})}),loadSession,protect(origin));
  api.use('/auth',auth);
  api.use('/admin',protectStaffOperations);
  api.use('/verifications',protectStaffOperations);
  api.use('/admin/reports',guard('ADMIN'),reportRoutes);
  api.use('/admin',admin);
  api.use('/seller',seller);
  api.use('/notifications',notifications);
  api.use('/verifications',verifications);
  api.use(shop);
  app.use((_req,_res,next)=>next(new Problem(404,'NOT_FOUND','Resource not found')));
  const errors:express.ErrorRequestHandler=(e,req,res,_next)=>{
    if(e instanceof Problem){res.status(e.status).json({error:{code:e.code,message:e.message}});return;}
    if(e instanceof ZodError){res.status(422).json({error:{code:'VALIDATION',message:'Check the supplied fields',fields:e.issues.map(i=>({field:i.path.join('.'),message:i.message}))}});return;}
    if(e instanceof Prisma.PrismaClientKnownRequestError){
      if(['P2002','P2003','P2004','P2025'].includes(e.code)){
        const missing=e.code==='P2025';res.status(missing?404:409).json({error:{code:missing?'NOT_FOUND':'CONFLICT',message:missing?'Resource not found':e.code==='P2002'?'A record with that unique value already exists':'The change conflicts with stored records'}});return;
      }
    }
    if(['entity.parse.failed','entity.too.large','encoding.unsupported'].includes(e?.type)){res.status(e.status).json({error:{code:'INVALID_BODY',message:e.type==='entity.too.large'?'Upload or request exceeds the size limit':'Invalid request body'}});return;}
    console.error('Unexpected API failure',{method:req.method,type:e?.name,code:e instanceof Prisma.PrismaClientKnownRequestError?e.code:undefined});
    res.status(500).json({error:{code:'INTERNAL',message:'An unexpected error occurred'}});
  };
  app.use(errors);
  return app;
}

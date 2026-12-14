import {defineConfig,devices} from '@playwright/test';
const baseURL=process.env.E2E_BASE_URL??'http://localhost:5173';
const frontend=new URL(baseURL);
const apiPort=Number(process.env.E2E_API_PORT??4000);
const apiURL=`http://127.0.0.1:${apiPort}`;
export default defineConfig({
  testDir:'./tests/e2e',fullyParallel:false,workers:1,timeout:60_000,
  use:{baseURL,trace:'retain-on-failure',...(process.env.E2E_CHANNEL?{channel:process.env.E2E_CHANNEL}:{})},
  webServer:process.env.E2E_START_SERVICES==='true'?[
    {command:process.env.E2E_PYTHON_API_COMMAND??'python -m storefront',cwd:'../backend',url:`${apiURL}/api/v1/health`,env:{PORT:String(apiPort),FRONTEND_ORIGIN:frontend.origin},timeout:120_000,stdout:'pipe',stderr:'pipe'},
    {command:`npm run dev -- --port ${Number(frontend.port||5173)}`,url:frontend.origin,env:{ERD_DEV_API_TARGET:apiURL},timeout:120_000,stdout:'pipe',stderr:'pipe'}
  ]:undefined,
  projects:[{name:'mobile',use:{...devices['Pixel 7']}},{name:'desktop',use:{...devices['Desktop Chrome']}}]
});

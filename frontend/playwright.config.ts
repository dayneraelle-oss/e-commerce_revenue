import {defineConfig,devices} from '@playwright/test';
export default defineConfig({
  testDir:'./tests/e2e',fullyParallel:false,workers:1,timeout:60_000,
  use:{baseURL:process.env.E2E_BASE_URL??'http://localhost:5173',trace:'retain-on-failure',...(process.env.E2E_CHANNEL?{channel:process.env.E2E_CHANNEL}:{})},
  webServer:process.env.E2E_START_SERVICES==='true'?[
    {command:process.env.E2E_PYTHON_API_COMMAND??'python -m storefront',cwd:'../backend',url:'http://localhost:4000/api/v1/health',timeout:120_000,stdout:'pipe',stderr:'pipe'},
    {command:'npm run dev',url:'http://localhost:5173',timeout:120_000,stdout:'pipe',stderr:'pipe'}
  ]:undefined,
  projects:[{name:'mobile',use:{...devices['Pixel 7']}},{name:'desktop',use:{...devices['Desktop Chrome']}}]
});

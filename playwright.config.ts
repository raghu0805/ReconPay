import { defineConfig } from '@playwright/test';

const E2E_BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT || 18080);
const E2E_SPA_PORT = Number(process.env.E2E_SPA_PORT || 18081);

export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  retries: 0,
  use: {
    baseURL: `http://127.0.0.1:${E2E_SPA_PORT}`,
    channel: 'chrome',
    headless: true,
    viewport: { width: 430, height: 900 },
  },
  webServer: [
    {
      command:
        `java -jar backend/build/libs/reconpay-backend-0.0.1-SNAPSHOT.jar --server.port=${E2E_BACKEND_PORT} --reconpay.otp.provider=console --reconpay.otp.demo-echo=true --spring.datasource.url="jdbc:h2:mem:reconpay_e2e;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH" --spring.h2.console.enabled=false`,
      url: `http://127.0.0.1:${E2E_BACKEND_PORT}/actuator/health`,
      timeout: 60000,
      reuseExistingServer: false,
    },
    {
      command: `node -e "process.env.SPA_PORT='${E2E_SPA_PORT}'; require('./e2e/serve-spa.cjs')"`,
      url: `http://127.0.0.1:${E2E_SPA_PORT}`,
      timeout: 30000,
      reuseExistingServer: false,
    },
  ],
  reporter: [['list']],
});

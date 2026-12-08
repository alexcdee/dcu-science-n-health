import { defineConfig, devices } from "@playwright/test";

const DB_PORT = "54330";
const APP_PORT = "3100";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${APP_PORT}` },
  webServer: [
    {
      command: "node scripts/local-db.mjs",
      env: { LOCAL_DB_PORT: DB_PORT },
      port: Number(DB_PORT),
    },
    {
      command: `npx next dev -p ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}/tickets/privacy`,
      timeout: 120_000,
      // Throwaway values for the local test server only.
      env: {
        DATABASE_URL: `postgres://postgres@127.0.0.1:${DB_PORT}/postgres`,
        ADMIN_PASSWORD: "e2e-local-admin-password",
        SESSION_SECRET: "e2e-local-session-secret",
      },
    },
  ],
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { defineConfig, devices } = require("@playwright/test");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { dirname, resolve } = require("node:path");

const __dirname = process.cwd();

const baseURL =
  process.env.PLAYWRIGHT_BASE_URL ??
  process.env.NEXT_PUBLIC_SITE_URL ??
  "http://localhost:3000";
const port = new URL(baseURL).port || "3000";
const useTestDb = process.env.MONGODB_URI_TEST;

module.exports = defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
    },
  ],
  webServer: useTestDb
    ? {
        command: `node ${resolve(__dirname, "start-test.mjs")}`,
        url: baseURL,
        timeout: 120000,
        reuseExistingServer: false,
      }
    : {
        command: `npm run start -- -p ${port}`,
        url: baseURL,
        timeout: 120000,
        reuseExistingServer: true,
      },
});
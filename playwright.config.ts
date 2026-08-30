import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 1,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "cd client && npm run dev",
      url: "http://localhost:3000",
      reuseExistingServer: true,
      timeout: 60000,
    },
    {
      command: "cd server && npm run dev",
      url: "http://localhost:4000/api/auth/me",
      reuseExistingServer: true,
      timeout: 60000,
    },
  ],
});

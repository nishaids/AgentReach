import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:" + (process.env.PORT ?? "4180");
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  timeout: 90000,
  expect: { timeout: 20000 },
  workers: 1,
  use: {
    baseURL,
    trace: "on-first-retry",
    launchOptions: {
      args: ["--enable-unsafe-swiftshader"],
      executablePath: process.env.CHROMIUM,
    },
  },
  webServer: {
    command: "node serve.mjs",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});

import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e/tests", testMatch: "security.spec.ts", workers: 1, retries: 0,
  outputDir: process.env.E2E_OUTPUT_DIR || "/tmp/capstone-security-browser",
  reporter: [["list"], ["json", { outputFile: process.env.SECURITY_REPORT || "/tmp/capstone-security-browser.json" }]],
  use: { baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:13100", launchOptions: { executablePath: process.env.CHROMIUM_PATH }, headless: true },
});

import { defineConfig } from "@playwright/test";

const outputDir = process.env.E2E_OUTPUT_DIR || "./.playwright-test-results";
const recordVideo = process.env.E2E_RECORD_VIDEO === "1";

export default defineConfig({
  testDir: "./e2e/tests",
  outputDir,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"], ["json", { outputFile: `${outputDir}/results.json` }]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:3101",
    browserName: "chromium",
    channel: "chrome",
    headless: true,
    video: recordVideo ? { mode: "on", size: { width: 1280, height: 720 } } : "off",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
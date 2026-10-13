import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  reporter: [
    ["list"],
    [
      "html",
      {
        outputFolder: "../docs/testing/results/playwright-report",
        open: "never",
      },
    ],
    [
      "json",
      {
        outputFile: "../docs/testing/results/playwright-results.json",
      },
    ],
  ],
  use: {
    baseURL: process.env.BASE_URL ?? "http://32.237.53.49:3000",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
});
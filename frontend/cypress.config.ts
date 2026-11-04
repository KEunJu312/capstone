import { defineConfig } from "cypress";

export default defineConfig({
  expose: { API_URL: process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000" },
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || "http://127.0.0.1:3000",
    specPattern: "cypress/e2e/**/*.cy.{js,jsx,ts,tsx}",
    supportFile: false,
  },

  screenshotsFolder: "../tmp/cypress/screenshots",
  videosFolder: "../tmp/cypress/videos",
  video: true,

  reporter: "mochawesome",
  reporterOptions: {
    reportDir: "../tmp/cypress/report",
    overwrite: false,
    html: true,
    json: true,
  },
});

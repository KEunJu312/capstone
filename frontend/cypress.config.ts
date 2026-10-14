import { defineConfig } from "cypress";

export default defineConfig({
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || "http://127.0.0.1:3000",
    specPattern: "cypress/e2e/**/*.cy.{js,jsx,ts,tsx}",
    supportFile: false,
  },

  screenshotsFolder: "../docs/testing/screenshots/cypress",
  videosFolder: "../docs/testing/results/cypress-videos",
  video: true,

  reporter: "mochawesome",
  reporterOptions: {
    reportDir: "../docs/testing/results/cypress-report",
    overwrite: false,
    html: true,
    json: true,
  },
});
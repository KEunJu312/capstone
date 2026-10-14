import type { Config } from "jest";
import nextJest from "next/jest.js";

const createJestConfig = nextJest({
  dir: "./",
});

const config: Config = {
  coverageProvider: "v8",
  testEnvironment: "jsdom",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],

  // Jest가 Playwright 테스트를 실행하지 않도록 제외
  testPathIgnorePatterns: [
    "/node_modules/",
    "<rootDir>/tests/",
  ],
};

export default createJestConfig(config);
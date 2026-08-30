/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/tests"],
  testMatch: ["**/*.test.ts"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  setupFiles: [],
  collectCoverageFrom: ["src/**/*.ts", "!src/index.ts", "!src/types/**"],
  coverageDirectory: "coverage",
  testTimeout: 15000,
};

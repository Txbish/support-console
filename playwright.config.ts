import { defineConfig } from "@playwright/test";
import { E2E_DATABASE_URL, E2E_PORT } from "./tests/e2e/env";

/** Uses the installed Chrome and a production build: `npm run build` first. */
export default defineConfig({
  testDir: "./tests/e2e",
  // Every test resets the same database.
  workers: 1,
  // Lets `--shard` split the tests in one file.
  fullyParallel: true,
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${E2E_PORT}`, channel: "chrome", trace: "retain-on-failure" },
  webServer: {
    command: `npx next start --port ${E2E_PORT}`,
    url: `http://localhost:${E2E_PORT}/api/session`,
    env: { DATABASE_URL: E2E_DATABASE_URL, SESSION_SECRET: "e2e-only-secret-".repeat(3) },
  },
});

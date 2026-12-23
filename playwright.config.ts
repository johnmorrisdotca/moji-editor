import { defineConfig } from "@playwright/test";
import { ENV } from "./e2e/fixture.ts";

const port = Number(process.env.MOJI_TEST_PORT);
if (!Number.isInteger(port) || port < 9376 || port > 9399)
  throw new Error("Set MOJI_TEST_PORT to a port from 9376 to 9399 (pnpm test:browser uses 9376).");

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  // A shared CI runner is slow enough for a pointer test to miss once; a test that fails three times is broken.
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: { baseURL: `http://localhost:${port}`, viewport: { width: 1600, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] },
  webServer: {
    command: `node e2e/fixture.ts && node server/server.ts ${port}`,
    url: `http://localhost:${port}/api/fonts`,
    reuseExistingServer: false,
    env: ENV,
  },
});

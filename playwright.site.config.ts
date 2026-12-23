// The public site's own tests, on ./site as `pnpm site` and `pnpm docs:site` left it.
import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.MOJI_SITE_PORT);
if (!Number.isInteger(port) || port < 9378 || port > 9399)
  throw new Error("Set MOJI_SITE_PORT to a port from 9378 to 9399 (pnpm test:site uses 9378).");

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${port}`, viewport: { width: 1440, height: 900 } },
  projects: [
    { name: "site", testMatch: "site.demo.ts" },
    // The family's docs test, copied unchanged. It takes these two names. Moji Editor is not a package, so it has no
    // exports to search for and no api.html: those two of its tests are left out.
    ...[
      { name: "chromium-desk", use: {} },
      { name: "chromium-phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    ].map((p) => ({ ...p, testMatch: "docs-site.demo.mjs", grepInvert: /search finds an export|api\.html keeps its old anchors/ })),
  ],
  webServer: { command: `node scripts/serve.mjs ${port}`, url: `http://127.0.0.1:${port}/try.html`, reuseExistingServer: false },
});

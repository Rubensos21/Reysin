import { defineConfig } from "@playwright/test";
const origin = "http://127.0.0.1:5188";
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.pw.ts",
  reporter: "list",
  timeout: 30000,
  workers: 1,
  use: {
    browserName: "chromium",
    baseURL: origin + "/playwright/gallery/index.html",
    serviceWorkers: "block",
    locale: "es-MX",
  },
  projects: [
    { name: "escritorio", use: { viewport: { width: 1366, height: 768 } } },
    {
      name: "movil",
      use: {
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
      },
    },
  ],
  webServer: {
    cwd: "./apps/web",
    command:
      "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5188 --strictPort",
    url: origin + "/playwright/gallery/index.html",
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  },
});

// Playwright suite for the WMS mock. Starts the dev server (or reuses one on :5199).
// Local: `npx playwright install chromium` once, then `pnpm test:e2e`. CI/containers with Chrome: CHROME_PATH=/usr/bin/google-chrome.
import { defineConfig } from '@playwright/test'
const exe = process.env.CHROME_PATH
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 15 * 60_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5199', viewport: { width: 1280, height: 800 }, trace: 'off', launchOptions: exe ? { executablePath: exe } : {} },
  webServer: { command: 'pnpm dev --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: true, timeout: 120_000 },
})

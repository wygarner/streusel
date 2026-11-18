import { defineConfig, devices } from '@playwright/test';

// Runs against the production build (`vite preview`), so the real CSPs and the opaque-origin module
// loading path are what's tested. `pnpm test:e2e` builds first. E2E_BASE_URL points the same tests at
// a running stack instead (e.g. http://127.0.0.1:8080 for docker compose, which tests Caddy's headers).
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: external ?? 'http://127.0.0.1:4173' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: external
    ? undefined
    : {
        command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: !process.env.CI,
      },
});

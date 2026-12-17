import { defineConfig, devices } from '@playwright/test'

// Against the fixture app's dev server (e2e/app): devtools exist only under vite dev. DEVTOOLS_PORT moves it off 4323.
const port = process.env.DEVTOOLS_PORT || '4323'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm exec vite e2e/app --config e2e/app/vite.config.ts --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})

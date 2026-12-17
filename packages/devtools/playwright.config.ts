import { defineConfig, devices } from '@playwright/test'

// Against the fixture app's dev server (e2e/app): devtools exist only under vite dev. DEVTOOLS_PORT moves it off 4323.
const port = process.env.DEVTOOLS_PORT || '4323'
// The same app with Vite DevTools on (e2e/hub): DEVTOOLS_HUB_PORT moves it off 4324.
const hubPort = process.env.DEVTOOLS_HUB_PORT || '4324'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', testIgnore: /hub\.spec/, use: { ...devices['Desktop Chrome'] } },
    { name: 'hub', testMatch: /hub\.spec/, use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${hubPort}` } },
  ],
  webServer: [{
    // The panel is built into dist/panel first: the plugin serves it from there.
    command: `pnpm build:panel && pnpm exec vite e2e/app --config e2e/app/vite.config.ts --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  }, {
    command: `pnpm exec vite --config e2e/hub/vite.config.ts --port ${hubPort} --strictPort`,
    url: `http://localhost:${hubPort}`,
    reuseExistingServer: false,
    timeout: 120_000,
  }],
})

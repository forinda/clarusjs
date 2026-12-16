import { defineConfig, devices } from '@playwright/test'

// The tests run against the built site (vite build + vite preview), never the dev server.
// UI_PORT moves it off 4322 (two runs at once, or a port already taken).
const port = process.env.UI_PORT || '4322'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  // A failing test keeps its trace in test-results/ (CI uploads that folder): open it with `npx playwright show-trace`.
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /ranking\.spec/ },
    // Timing budgets (ranking.spec.ts) run after everything else, one test at a time: under a full parallel run other
    // workers' CPU use made them fail now and then, with code that measures well inside them alone.
    { name: 'timing', use: { ...devices['Desktop Chrome'] }, testMatch: /ranking\.spec/, dependencies: ['chromium'], fullyParallel: false },
  ],
  webServer: {
    command: `pnpm build && pnpm preview --port ${port} --strictPort`,
    env: { NO_ANALYTICS: '1' }, // no Tag Manager in the tested build (src/head.ts)
    url: `http://localhost:${port}`,
    // Never test a stale build: a server already on the port is an error, not something to reuse.
    reuseExistingServer: false,
    // The build runs first (about 80 s on a CI runner, 2 minutes on a slow one): room for both, and the preview.
    timeout: 300_000,
  },
})

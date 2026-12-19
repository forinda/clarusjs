import { defineConfig, devices } from '@playwright/test'

// The tests run against the built site (vite build + vite preview), never the dev server.
// DOCS_PORT moves it off 4321 (two runs at once, or a port already taken).
const port = process.env.DOCS_PORT || '4321'

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/pages.setup.ts', // the pages read once, before hmr.spec edits one (#1672)
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  // A failing test keeps its trace in test-results/ (CI uploads that folder): open it with `npx playwright show-trace`.
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm build && pnpm preview --host :: --port ${port} --strictPort`, // :: answers localhost and 127.0.0.1 alike (an embed test uses both)
    env: { NO_ANALYTICS: '1' }, // no Tag Manager in the tested build (src/head.ts)
    url: `http://localhost:${port}`,
    // Never test a stale build: a server already on the port is an error, not something to reuse.
    reuseExistingServer: false,
    // The build runs first (about 80 s on a CI runner, 2 minutes on a slow one): room for both, and the preview.
    timeout: 300_000,
  },
})

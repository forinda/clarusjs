import { defineConfig, devices } from '@playwright/test'

// Against the built app under vite preview (pnpm test builds it first). NOTES_PORT moves it off 4396.
const port = process.env.NOTES_PORT || '4396'

export default defineConfig({
  testDir: 'e2e',
  // One worker: the tests share the server's one store, which keeps NOTES_LIMIT notes for everyone.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: `pnpm exec vite preview --port ${port} --strictPort`, url: `http://localhost:${port}`, reuseExistingServer: false, timeout: 120_000, env: { NOTES_LIMIT: '3' } },
})

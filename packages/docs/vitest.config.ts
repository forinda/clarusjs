import { defineConfig } from 'vitest/config'

// Unit tests only: e2e/ holds the Playwright tests (pnpm docs:test). The testing guide's examples (shown on
// /guide/testing) are a small app in test/guide, run as a project with its own vite.config.ts, as an app runs them;
// getting started's (/guide/getting-started) are test/getting-started, the project that page makes.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['test/**/*.test.ts'], exclude: ['test/guide/**', 'test/getting-started/**'] } },
      'test/guide/vite.config.ts',
      'test/getting-started/vite.config.ts',
    ],
  },
})

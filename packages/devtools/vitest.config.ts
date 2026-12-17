import { defineConfig } from 'vitest/config'

// Removes the temp directories each test file makes (#436). The Playwright tests (e2e/) run with `pnpm test:e2e`.
export default defineConfig({ test: { include: ['test/**/*.test.ts'], setupFiles: ['../../scripts/vitest-temp-dirs.ts'] } })

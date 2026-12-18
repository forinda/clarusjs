import { defineConfig } from 'vitest/config'

// Removes the temp directories each test file makes (#436). Only test/*.test.ts: templates/ and the plugin a test
// generates (test/.tmp) hold test files of their own.
export default defineConfig({ test: { include: ['test/*.test.ts'], setupFiles: ['../../scripts/vitest-temp-dirs.ts'] } })

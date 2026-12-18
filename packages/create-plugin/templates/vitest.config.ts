import { defineConfig } from 'vitest/config'

// Each test runs real builds of the fixture site.
export default defineConfig({ test: { testTimeout: 120_000 } })

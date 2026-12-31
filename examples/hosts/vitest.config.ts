import { defineConfig } from 'vitest/config'

// The site is built once (test/build.ts); each test file starts its hosts on that build
export default defineConfig({ test: { globalSetup: ['test/build.ts'], hookTimeout: 120_000 } })

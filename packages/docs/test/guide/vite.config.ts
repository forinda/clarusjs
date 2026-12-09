// vite.config.ts: one config for the site and its tests. Vitest reads it too, so tests compile .tscl files with the
// same plugin options as the site (its route modes, say).
import { defineConfig } from 'vitest/config'
import clarusjs from 'clarusjs/vite'

export default defineConfig({
  plugins: [clarusjs({ routes: { '/account': 'server' } })],
  // Where your unit tests live; Playwright's e2e/*.spec.ts stay out of Vitest.
  test: { include: ['src/**/*.test.ts'] },
})

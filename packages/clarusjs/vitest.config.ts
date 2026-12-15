import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: {
    alias: [
      {
        find: 'clarusjs/runtime/server',
        replacement: fileURLToPath(new URL('./src/runtime/server.ts', import.meta.url)),
      },
      { find: 'clarusjs/runtime', replacement: fileURLToPath(new URL('./src/runtime/index.ts', import.meta.url)) },
      { find: 'clarusjs/motion', replacement: fileURLToPath(new URL('./src/runtime/motion.ts', import.meta.url)) },
    ],
  },
  // DOM tests opt in with `// @vitest-environment happy-dom`. It isn't a browser: `el.replaceWith(el)` removes the
  // element there, where browsers leave it in place (#1055; happy-dom 21). No runtime path replaces a node with itself;
  // prove anything that might in a real browser (packages/docs/e2e). Pinned by test/runtime/happy-dom-replacewith.test.ts.
  // Removes the temp directories each test file makes (#436).
  test: { setupFiles: ['../../scripts/vitest-temp-dirs.ts'] },
})

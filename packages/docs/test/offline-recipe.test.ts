// #921: the Offline guide shows the plugin this site uses for its demo (src/offline.ts), so what it shows is what the
// demo's browser test runs.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

test('the Offline guide shows src/offline.ts as it is, from its imports on', () => {
  const file = readFileSync(resolve(import.meta.dirname, '../src/offline.ts'), 'utf8')
  const guide = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/offline.md'), 'utf8')
  const shown = /```ts\n\/\/ src\/offline\.ts\n([\s\S]*?)\n```/.exec(guide)?.[1]
  expect(shown).toBe(file.slice(file.indexOf('import { createHash }')).trimEnd())
})

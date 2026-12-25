// #921: the Offline guide shows the plugin this site uses for its demo (src/offline.ts), so what it shows is what the
// demo's browser test runs.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { cacheName } from '../src/offline.ts'

test('the Offline guide shows src/offline.ts as it is, from its imports on', () => {
  const file = readFileSync(resolve(import.meta.dirname, '../src/offline.ts'), 'utf8')
  const guide = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/offline.md'), 'utf8')
  const shown = /```ts\n\/\/ src\/offline\.ts\n([\s\S]*?)\n```/.exec(guide)?.[1]
  expect(shown).toBe(file.slice(file.indexOf('import { createHash }')).trimEnd())
})

test('a worker deletes only its own folder\'s old caches, whatever the folder names hold', () => {
  // the worker's rule: its own caches are those named like its own up to the last ':' (src/offline.ts, activate)
  const mine = (name: string) => name.slice(0, name.lastIndexOf(':') + 1)
  const folders = ['/app/', '/app/:site/', '/app/:', '/docs/demos/offline/']
  for (const a of folders) for (const b of folders) {
    if (a !== b) expect(cacheName(b, 'abc123').startsWith(mine(cacheName(a, 'def456'))), `${a} vs ${b}`).toBe(false)
  }
  expect(cacheName('/app/', 'abc123').startsWith(mine(cacheName('/app/', 'def456')))).toBe(true) // its own older build
})

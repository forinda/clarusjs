// #887 P9: what renders in the browser (islands' children, client routes) is found in one walk of the imports, not one
// walk per island and per client page.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { reachableComponents } from '../../src/vite/build.ts'

vi.mock('../../src/vite/build.ts', async (original) => {
  const m = await original<typeof import('../../src/vite/build.ts')>()
  return { ...m, reachableComponents: vi.fn(m.reachableComponents) }
})
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 })

test('islands and client routes: one walk, and every child that renders in the browser is still found', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-reach-'))
  const w = (path: string, text: string) => { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), text) }
  const note = `<script server>\n  const at = 'build time'\n</script>\n<p>{{ at }}</p>\n`
  const island = (child: string) => `@import ${child.replace(/-(\w)/, (_, c) => c.toUpperCase())} from './${child}.tscl'\n<script>\n  let n = state(0)\n</script>\n<div>\n  <button type="button" (click)="n++">{{ n }}</button>\n  <${child} />\n</div>\n`
  w('src/components/note-a.tscl', note)
  w('src/components/note-b.tscl', note)
  w('src/components/note-c.tscl', note)
  w('src/components/island-a.tscl', island('note-a'))
  w('src/components/island-b.tscl', island('note-b'))
  w('src/pages/app/index.tscl', `@import noteC from '../../components/note-c.tscl'\n<note-c />\n`)
  vi.mocked(reachableComponents).mockClear()
  const result = check({ root, typescript: resolve(import.meta.dirname, '../../node_modules/typescript'), routes: { '/app': 'client' } })
  expect(result.diagnostics.map((d) => d.file).sort()).toEqual(['src/components/note-a.tscl', 'src/components/note-b.tscl', 'src/components/note-c.tscl'])
  // One for what renders in the browser, one for the components the pages reach.
  expect(vi.mocked(reachableComponents)).toHaveBeenCalledTimes(2)
})

// #1649: a server route's islands are picked per request, but the page graph knows which components it may ship.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { mayShip, type Files } from '../../src/vite/graph.ts'

test('a page may ship the islands it and its components reach; static ones are left out', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-may-ship-'))
  const src: Record<string, string> = {
    'src/pages/admin.tscl': "@import card from '../components/card.tscl'\n<card />\n",
    'src/pages/plain.tscl': '<p>plain</p>\n',
    'src/components/card.tscl': "@import counter from './counter.tscl'\n<div><counter /></div>\n",
    'src/components/counter.tscl': '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n',
  }
  for (const [path, text] of Object.entries(src)) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  const files = {
    folders: [{ dir: 'src/pages', prefix: '' }],
    pages: () => ['src/pages/admin.tscl', 'src/pages/plain.tscl'].map((p) => resolve(root, p)),
    layouts: () => [], names: () => undefined, compileOptions: () => ({}), read: (f: string) => readFileSync(f, 'utf8'),
  } as unknown as Files
  const ships = mayShip(root, files)
  expect(ships('/admin')).toEqual(['src/components/counter.tscl'])
  expect(ships('/plain')).toEqual([])
  expect(ships('/missing')).toEqual([])
})

test('#1657 review: a page from a configured source (not .tscl) counts when it is stateful', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-may-ship-md-'))
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/note.md'), 'stateful')
  const files = {
    folders: [{ dir: 'src/pages', prefix: '' }],
    pages: () => [resolve(root, 'src/pages/note.md')],
    layouts: () => [], names: () => undefined, compileOptions: () => ({}),
    read: () => '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n', // as a source's toTscl gives it
  } as unknown as Files
  expect(mayShip(root, files)('/note')).toEqual(['src/pages/note.md'])
})

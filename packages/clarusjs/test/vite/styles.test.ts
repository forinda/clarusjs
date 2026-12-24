// Component styles (#728 review): compiled CSS is cached per source and per scope; dev and build order them alike.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { componentCss, styleOrder, writeStyles } from '../../src/vite/styles.ts'
import type { Files } from '../../src/vite/graph.ts'
import { scopeFor } from '../../src/vite/shared.ts'

const files = (found: string[] = []) => ({ read: (f: string) => readFileSync(f, 'utf8'), layouts: () => undefined, names: () => undefined, compileOptions: (f: string, root: string) => ({ scope: scopeFor(root, f) }), find: () => found }) as unknown as Files

test('one component used by two apps is compiled for each app\'s scope (the cache knows the scope)', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-styles-'))
  const shared = resolve(dir, 'shared/card.tscl')
  mkdirSync(resolve(dir, 'shared'), { recursive: true })
  writeFileSync(shared, '<p>card</p>\n<style scoped>\n  p { color: red; }\n</style>\n')
  const a = componentCss(resolve(dir, 'app-a'), files(), shared)
  const b = componentCss(resolve(dir, 'apps/app-b'), files(), shared) // deeper: another relative path, another scope
  const scope = (css: string) => /cl-c-[\w-]+/.exec(css)?.[0]
  expect(scope(a)).toBeTruthy()
  expect(scope(b)).toBeTruthy()
  // Each app's scope comes from the path relative to its root: different roots, different scopes
  expect(scope(a)).not.toBe(scope(b))
})

test('styleOrder: src/ files in the order src/ lists them, then the rest (packages) by path, the same for dev and build', () => {
  const root = '/app'
  const order = styleOrder(root, files(['/app/src/b.tscl', '/app/src/a.tscl']))
  expect(['/pkg/z/x.tscl', '/app/src/a.tscl', '/pkg/a/y.tscl', '/app/src/b.tscl'].sort(order)).toEqual(['/app/src/b.tscl', '/app/src/a.tscl', '/pkg/a/y.tscl', '/pkg/z/x.tscl'])
})

test('writeStyles leaves a sheet alone when its content is unchanged (#1051: the config hook runs per environment); one no page links goes (#824 P1)', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-styles-write-'))
  const card = resolve(root, 'src/card.tscl')
  mkdirSync(resolve(root, 'src'), { recursive: true })
  writeFileSync(card, '<p>card</p>\n<style>\n  p { color: red; }\n</style>\n')
  const app = { ...files([card]), components: () => [card] } as unknown as Files
  const sheets = new Map([['cl-styles-x', [card]]])
  const out = resolve(root, '.clarusjs/styles/cl-styles-x.css')
  expect(writeStyles(root, app, sheets)).toEqual(new Map([['cl-styles-x', out]]))
  const past = new Date(Date.now() - 60_000)
  utimesSync(out, past, past)
  const before = statSync(out).mtimeMs
  writeStyles(root, app, sheets)
  expect(statSync(out).mtimeMs).toBe(before)
  // A change is written.
  writeFileSync(card, '<p>card</p>\n<style>\n  p { color: blue; }\n</style>\n')
  writeStyles(root, app, sheets)
  expect(readFileSync(out, 'utf8')).toContain('blue')
  // A set no page has any more: its sheet goes
  writeStyles(root, app, new Map([['cl-styles-y', [card]]]))
  expect(existsSync(out)).toBe(false)
})

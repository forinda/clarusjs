// #2016: a component outside the root, with no package name to call it by, builds the same URL in every checkout.
import { mkdirSync, writeFileSync, mkdtempSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { build, files } from './sweep/h.ts'
vi.setConfig({ testTimeout: 120_000 })
function mono(prefix: string) {
  const top = mkdtempSync(resolve(tmpdir(), prefix))
  const w = (p: string, t: string) => { mkdirSync(resolve(top, p, '..'), { recursive: true }); writeFileSync(resolve(top, p), t) }
  w('package.json', '{ "private": true }') // a workspace root without a name
  w('shared/count.tscl', `<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>`)
  w('site/src/pages/index.tscl', `@import count from '../../../shared/count.tscl'\n<html><head><title>T</title></head><body><count /></body></html>`)
  mkdirSync(resolve(top, 'site/node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../../..'), resolve(top, 'site/node_modules/clarusjs'), 'junction')
  return resolve(top, 'site')
}
test('#2016 an island outside the root gets the same built URL in two checkouts', async () => {
  const a = mono('clarus-mono-a-'), b = mono('clarus-mono-other-checkout-')
  await build(a); await build(b)
  expect(files(b)).toEqual(files(a))
})

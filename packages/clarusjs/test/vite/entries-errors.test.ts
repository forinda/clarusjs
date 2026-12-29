// #2017: a failing entries() names its file, as load() and render failures do.
import { expect, test, vi } from 'vitest'
import { app, build } from './sweep/h.ts'
vi.setConfig({ testTimeout: 120_000 })
const doc = (t: string) => `<html><head><title>${t}</title></head><body>${t}</body></html>`
for (const [name, body] of [
  ['entries() throws', "export const entries = () => { throw new Error('boom in entries') }\n"],
  ['entries() returns an object, not a list', "export const entries = () => ({ id: 'a' })\n"],
] as const) test(`#2017 ${name}: the error names src/pages/p/[id].load.ts`, async () => {
  const root = app({ 'src/pages/index.tscl': doc('Home'), 'src/pages/p/[id].tscl': doc('P'), 'src/pages/p/[id].load.ts': body })
  await expect(build(root)).rejects.toThrow(/src\/pages\/p\/\[id\]\.load\.ts/)
})

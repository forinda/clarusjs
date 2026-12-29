// #2013: the link check reads a dynamic page's path as its links do.
import { expect, test, vi } from 'vitest'
import { app, build } from './sweep/h.ts'
vi.setConfig({ testTimeout: 120_000 })
const doc = (t: string, body = '') => `<html><head><title>${t}</title></head><body>${body}</body></html>`
for (const id of ['café', 'x y']) test(`#2013 a link to the built page /p/${id} passes the link check`, async () => {
  const root = app({
    'src/pages/index.tscl': doc('Home', `<a href="/p/${encodeURIComponent(id)}">to it</a>`),
    'src/pages/p/[id].tscl': doc('P'),
    'src/pages/p/[id].load.ts': `export const entries = () => [{ id: ${JSON.stringify(id)} }]\n`,
  })
  await expect(build(root)).resolves.toBeDefined()
})

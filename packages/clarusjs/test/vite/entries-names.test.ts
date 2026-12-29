// #2015: entries() duplicates, and pages that would be one file on another system.
import { expect, test, vi } from 'vitest'
import { app, build, read } from './sweep/h.ts'
vi.setConfig({ testTimeout: 120_000 })
const doc = (t: string, body = '') => `<html><head><title>${t}</title></head><body>${body}</body></html>`
const site = (list: string) => app({
  'src/pages/index.tscl': doc('Home'),
  'src/pages/p/[id].tscl': '@input id: string\n' + doc('P', '{{ id }}'),
  'src/pages/p/[id].load.ts': `export const entries = () => ${list}\nexport const load = ({ params }) => ({ id: params.id })\n`,
})
test('#2015 entries() listing a page twice: one <loc> in the sitemap', async () => {
  const root = site("[{ id: 'a' }, { id: 'a' }]")
  await build(root, { site: { url: 'https://example.com' } })
  const locs = [...read(root, 'sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  expect(locs).toEqual(['https://example.com/', 'https://example.com/p/a'])
})
test('#2015 entries() values that name one file on a case-insensitive or normalising file system (macOS, Windows) are reported', async () => {
  const root = site("[{ id: 'Foo' }, { id: 'foo' }, { id: '\\u00e9' }, { id: 'e\\u0301' }]")
  const warnings = await build(root)
  expect(warnings.filter((w) => /one file/.test(w))).toEqual(expect.arrayContaining([expect.stringMatching(/\/p\/Foo and \/p\/foo/), expect.stringMatching(/\/p\/%C3%A9 and \/p\/e%CC%81/)]))
})

test('#2015 review: pages under a folder with a literal % are compared by the files they are written to', async () => {
  const { fileClashes } = await import('../../src/vite/build-app.ts')
  expect(fileClashes(['/100%/%C3%89', '/100%/%C3%A9', '/100%/x'])).toEqual([['/100%/%C3%89', '/100%/%C3%A9']])
  expect(fileClashes(['/a/__data.json', '/A/__data.json'])).toEqual([['/a/__data.json', '/A/__data.json']])
})

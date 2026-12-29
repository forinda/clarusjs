// #2018: a page file named with # or ? builds, or is refused by its name.
import { expect, test, vi } from 'vitest'
import { app, build } from './sweep/h.ts'
vi.setConfig({ testTimeout: 120_000 })
const doc = (t: string) => `<html><head><title>${t}</title></head><body>${t}</body></html>`
// Not on Windows, whose file names can't hold "?"
for (const name of ['c#', 'what?']) test.skipIf(process.platform === 'win32')(`#2018 page ${name}.tscl is refused by its name`, async () => {
  const root = app({ 'src/pages/index.tscl': doc('Home'), [`src/pages/${name}.tscl`]: doc('Odd') })
  await expect(build(root)).rejects.toThrow(`src/pages/${name}.tscl: a file name can't hold "?" or "#"`)
})

test.skipIf(process.platform === 'win32')('#2018 review: a page source\'s file outside the page folders (no page, no component) may hold #', async () => {
  const note = { extension: '.note', toTscl: (code: string) => `<p>${code}</p>` }
  const root = app({ 'src/pages/index.tscl': doc('Home'), 'src/parts/c#.note': 'a part' })
  await expect(build(root, { sources: [note] } as never)).resolves.toBeDefined()
})

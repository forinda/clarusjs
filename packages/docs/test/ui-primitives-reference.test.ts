// #1201: the ui-primitives reference is generated from the part files, so every part has an entry; this keeps each
// part carrying the header comment its entry is made from, and checks the rendered page names every one.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from 'vitest'
import { compile } from 'clarusjs/compiler'

const dir = resolve(import.meta.dirname, '../node_modules/@clarusjs/ui-primitives/src')
const parts = readdirSync(dir).filter((f) => f.endsWith('.tscl')).map((f) => f.slice(0, -5))

test('every ui-primitives part starts with a header comment saying what it is', () => {
  const missing = parts.filter((p) => !/^\s*\{\{--[\s\S]{40,}?--\}\}/.test(readFileSync(resolve(dir, p + '.tscl'), 'utf8')))
  expect(missing).toEqual([])
})

test('the reference page renders an entry for every part, with its slots, data-parts and API', async () => {
  expect(readFileSync(resolve(import.meta.dirname, '../src/pages/reference/ui-primitives.md'), 'utf8')).toContain('<parts-reference />')
  const source = readFileSync(resolve(import.meta.dirname, '../src/components/parts-reference.tscl'), 'utf8')
  const code = compile(source, { file: 'parts-reference.tscl', target: 'server' }).code
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const tmp = mkdtempSync(resolve(import.meta.dirname, '.tmp/parts-reference-'))
  writeFileSync(resolve(tmp, 'server.mjs'), code)
  const { render } = (await import(pathToFileURL(resolve(tmp, 'server.mjs')).href)) as { render(p: object): Promise<string> }
  const html = await render({})
  for (const p of parts) expect(html, p).toContain(`id="part-${p}"`)
  expect(html).toContain(`${parts.length} parts in`)
  // the new pieces: slots, compose mode in the header text, data-parts, models
  expect(html).toMatch(/id="part-listbox"[\s\S]*?Compose mode[\s\S]*?<code>empty<\/code>[\s\S]*?<code>listbox-empty<\/code>/)
  expect(html).toMatch(/id="part-menu-checkbox-item"[\s\S]*?<code>indicator<\/code>[\s\S]*?\[\(checked\)\]/)
})

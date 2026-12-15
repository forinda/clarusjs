// #880 item 1: ```tscl blocks use the extension's own grammar (a copy in src/tscl-grammar.ts), so the docs colour
// templates as the editor does. The copy must match the extension's files.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { compile } from 'clarusjs/compiler'
import markdown from '../src/index.ts'
import { bindings, template } from '../src/tscl-grammar.ts'

const syntaxes = resolve(import.meta.dirname, '../../vscode/syntaxes')
const md = (code: string) => markdown().toTscl(code, '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })

test('the grammar copy matches packages/vscode/syntaxes (UPDATE=1 copies it)', () => {
  const read = (f: string) => JSON.parse(readFileSync(resolve(syntaxes, f), 'utf8'))
  const [t, b] = [read('tscl.tmLanguage.json'), read('tscl-bindings.tmLanguage.json')]
  if (process.env.UPDATE) {
    const file = resolve(import.meta.dirname, '../src/tscl-grammar.ts')
    const src = readFileSync(file, 'utf8')
    writeFileSync(file, src.replace(/export const template = [\s\S]*?\n\nexport const bindings = [\s\S]*?\n\n\/\*\*/, `export const template = ${JSON.stringify(t, null, 2)}\n\nexport const bindings = ${JSON.stringify(b, null, 2)}\n\n/**`))
    return
  }
  expect(template).toEqual(t)
  expect(bindings).toEqual(b)
})

test('#880: a tscl block colours what only the template grammar knows (@import, a binding\'s name), and still compiles', () => {
  const out = md("```tscl\n@import card from './card.tscl'\n<card [title]=\"t\" (rate)=\"go($event)\" />\n```\n")
  expect(out).toMatch(/&#64;<span style="--shiki-light:[^"]*">import</) // a directive, coloured (Angular's grammar left it as text)
  expect(out).toMatch(/--shiki-light:[^"]*">title</)
  expect(() => compile(out, { file: 'x.tscl', target: 'server' })).not.toThrow()
})

// #2051: frontmatter edge cases: characters a string can't hold as written, YAML that doesn't parse, and a scalar.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { compile } from 'clarusjs/compiler'
import { check } from '../../clarusjs/src/cli/check.ts'
import markdown from '../src/index.ts'

const md = markdown({ layout: '/src/layouts/docs.tscl' })
const at = (code: string, file = '/app/src/pages/guide/intro.md') => md.toTscl(code, file, { route: '/guide/intro', root: '/app', addDependency: () => {} })
const server = (tscl: string) => compile(tscl.replace(/^@import cl-layout.*\n/, '').replace(/<cl-layout ([^>]*)>/, '<div data-x $1>').replace(/<\/cl-layout>/, '</div>'), { file: 'pages/x.tscl', target: 'server' })

test('#2051 a title, description or heading holding a carriage return or U+2028/9 compiles, and keeps it', () => {
  for (const ch of ['\\r', '\\u2028', '\\u2029']) {
    const out = at(`---\ntitle: "a${ch}b"\ndescription: "c${ch}d"\n---\n\n# Heading\n`)
    expect(() => server(out), ch).not.toThrow()
    expect(out, ch).not.toMatch(/[\r\u2028\u2029]/)
  }
})

test('#2051 frontmatter YAML that does not parse: the error names the page and the line, in the page', () => {
  expect(() => at('---\ntitle: Hi\ntags: [unclosed\n---\n# Hi\n')).toThrow(/^src\/pages\/guide\/intro\.md:3:\d+ invalid frontmatter: /)
  try { at('---\ntitle: Hi\ntags: [unclosed\n---\n# Hi\n') } catch (e) { expect(e).toMatchObject({ line: 3 }) }
})

// A value holding ": " (description: Voice: something) reads as a second key in YAML: the error says to quote it, at
// the page's line, with none of the YAML's own line numbers (counted inside the frontmatter, one off)
test('a value with a colon and a space: the error names the page\'s line and says to quote the value', () => {
  let error: Error & { line?: number } = new Error('none')
  try { at('---\ntitle: Voice\ndescription: Voice: something\n---\n# Voice\n') } catch (e) { error = e as Error }
  expect(error.message).toBe('src/pages/guide/intro.md:3:14 invalid frontmatter: description\'s value holds a colon that YAML reads as a new key: put the value in quotes, description: "Voice: something"')
  expect(error.line).toBe(3)
  try { at('---\ntitle: Ends with:\n---\n# Hi\n') } catch (e) { error = e as Error }
  expect(error.message).toMatch(/put the value in quotes, title: "Ends with:"$/)
  // #2164 review: a comment stays outside the quotes; a quoted key keeps YAML's own message, not a broken suggestion
  try { at('---\ndescription: Voice: something # editor note\n---\n# Hi\n') } catch (e) { error = e as Error }
  expect(error.message).toMatch(/put the value in quotes, description: "Voice: something" # editor note$/)
  try { at('---\n"key: part": Voice: something\n---\n# Hi\n') } catch (e) { error = e as Error }
  expect(error.message).toMatch(/invalid frontmatter: Nested mappings are not allowed in compact mappings$/)
})

test('another YAML error keeps its message, without the YAML\'s own line and column', () => {
  let error = new Error('none')
  try { at('---\ntitle: Hi\ntags: [unclosed\n---\n# Hi\n') } catch (e) { error = e as Error }
  expect(error.message).not.toMatch(/at line \d+, column \d+/)
  expect(error.message).toMatch(/invalid frontmatter: .*flow sequence/i) // the YAML's reason is kept (#2164 review)
})

test('#2051 frontmatter that is a scalar or a list, not key: value lines, is an error naming the page', () => {
  expect(() => at('---\njust text\n---\nHi\n')).toThrow(/^src\/pages\/guide\/intro\.md:2:1 the frontmatter is a string, not key: value lines/)
  expect(() => at('---\n- a\n- b\n---\nHi\n')).toThrow(/is a list, not key: value lines/)
  expect(at('---\n# only a comment\n---\nHi\n')).not.toContain('frontmatter: JSON.parse') // empty: none
})

test('#2051 clarusjs check reports a frontmatter error at its line', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-content-front-'))
  for (const [file, text] of Object.entries({ 'src/layouts/docs.tscl': '<html><body><slot /></body></html>\n', 'src/pages/guide.md': '---\ntitle: Guide\ntags: [x\n---\n\nText.\n' })) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  const typescript = resolve(import.meta.dirname, '../node_modules/typescript')
  const [d] = check({ root, typescript, sources: [md] }).diagnostics
  expect(d).toMatchObject({ file: 'src/pages/guide.md', line: 3, severity: 'error' })
  expect(d!.message).toMatch(/invalid frontmatter/)
}, 30_000)

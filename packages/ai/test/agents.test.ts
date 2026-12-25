// #344: `clarusjs-ai agents` writes the clarusjs section of a project's AGENTS.md, and keeps the rest of the file.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { compile, lint } from 'clarusjs/compiler'
import { expect, test } from 'vitest'
import { writeAgents, guidance, START, END } from '../src/agents.ts'

const dir = () => mkdtempSync(resolve(tmpdir(), 'clarus-agents-'))

test('a new AGENTS.md: the clarusjs section between markers', () => {
  const root = dir()
  expect(writeAgents(root)).toBe('created')
  const text = readFileSync(resolve(root, 'AGENTS.md'), 'utf8')
  expect(text.startsWith(`${START}\n## clarusjs\n`)).toBe(true)
  expect(text.trimEnd().endsWith(END)).toBe(true)
})

test("an existing AGENTS.md keeps its own content: the section is added once, then updated in place", () => {
  const root = dir()
  writeFileSync(resolve(root, 'AGENTS.md'), '# My app\n\nOur rules.\n')
  expect(writeAgents(root)).toBe('added')
  const once = readFileSync(resolve(root, 'AGENTS.md'), 'utf8')
  expect(once.startsWith('# My app\n\nOur rules.\n\n' + START)).toBe(true)
  writeFileSync(resolve(root, 'AGENTS.md'), once.replace('## clarusjs', '## clarusjs (old)') + '\nMore of ours.\n')
  expect(writeAgents(root)).toBe('updated')
  const twice = readFileSync(resolve(root, 'AGENTS.md'), 'utf8')
  expect(twice).toBe(once + '\nMore of ours.\n')
  expect(writeAgents(root)).toBe('unchanged')
})

test('every tscl example in the guidance compiles and passes lint (it can not drift from the compiler)', () => {
  const blocks = [...guidance().matchAll(/```tscl\n([\s\S]*?)```/g)].map((m) => m[1]!)
  expect(blocks.length).toBeGreaterThan(0)
  for (const source of blocks) {
    const file = 'src/components/example.tscl'
    expect(() => compile(source, { file, target: 'client' })).not.toThrow()
    expect(lint(source, file)).toEqual([])
  }
})

test('the guidance names the features agents miss without it: enter animations, view transitions, URL state, kebab-case tags', () => {
  const text = guidance()
  for (const s of ['@starting-style', 'viewTransitions()', 'setSearch(', 'searchParams', "{ scroll: false }", 'navigationState()', '`<user-card>`'])
    expect(text, s).toContain(s)
})

test('#894: the guidance says where tests go and how to write them (render() in Vitest, data-cl-ready in Playwright)', () => {
  const text = guidance()
  expect(text).toContain('### Tests')
  for (const t of ['src/**/*.test.ts', "import { render } from './x.tscl'", 'dist/server/index.mjs', 'data-cl-ready', 'https://clarusjs.com/guide/testing']) expect(text).toContain(t)
})

// #1823: the guide fell behind the API once (endpoints without defineHandler, forms with a hand-written fetch). Every
// public entry point of clarusjs is named in it, or left out here on purpose, with the reason.
test('#1823: every public clarusjs entry point is named in the guidance, or on the list of ones left out', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../clarusjs/package.json', import.meta.url), 'utf8')) as { publishConfig: { exports: Record<string, unknown> } }
  const left: Record<string, string> = {
    './compiler': 'tooling, not app code',
    './runtime': 'used by compiled output, not written by hand',
    './runtime/server': 'used by compiled output, not written by hand',
    './vite': 'the plugin, already set up in vite.config.ts',
    './plugin': 'for plugin authors',
    './plugin/testing': 'for plugin authors',
    './forms/testing': 'tests of forms, in their own guide',
    './forms/steps': 'imported by compiled output, not written by hand',
    './manifest': 'build output, for hosts',
    './node': 'for apps with their own server',
    './icons': 'small, found from the docs',
    './seo': 'small, found from the docs',
    './motion': 'small, found from the docs',
    './interop': 'for mounting other frameworks, rare',
  }
  const text = guidance()
  const missing = Object.keys(pkg.publishConfig.exports).filter((key) => !(key in left) && !text.includes(`clarusjs/${key.slice(2)}`))
  expect(missing, 'name these in templates/AGENTS.md, or add them to the list above with the reason').toEqual([])
  // A key left out that no longer exists is dropped from the list
  expect(Object.keys(left).filter((key) => !(key in pkg.publishConfig.exports))).toEqual([])
  for (const wanted of ['defineHandler(', 'files:', 'bodyLimit', 'fail(', 'api(', 'action(', 'upload(', "clarusjs/env", '@clarusjs/ui-primitives']) expect(text, wanted).toContain(wanted)
  expect(text).not.toMatch(/: RequestHandler = /)
})

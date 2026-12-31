// #2116: head.tags written in the wrong shape failed every request with "object is not iterable", and clarusjs check
// said "No errors." (Vite loads vite.config.ts without type-checking it). The plugin now refuses the entry when it's
// made, naming it, and check reports that on the config instead of crashing.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { loadProject } from '../../src/cli/project.ts'
import clarusjs from '../../src/vite/plugin.ts'

const make = (tags: unknown) => () => clarusjs({ head: { tags: tags as never } })

test('an object instead of a tag names the entry and shows the tag form', () => {
  expect(make([{ name: 'description', content: 'Hello' }])).toThrow(
    `clarusjs: head.tags[0] must be a tag, [name, attributes, content?], such as ['meta', { name: 'description', content: 'Hello' }]; got {"name":"description","content":"Hello"}`,
  )
})

test('each part of a tag is checked, by its place', () => {
  expect(make({ meta: {} })).toThrow(/^clarusjs: head\.tags must be a list of tags/)
  expect(make([['meta', { name: 'a' }], [1, {}]])).toThrow(/^clarusjs: head\.tags\[1\]\[0\], the tag's name, must be a name such as 'meta', got 1/)
  expect(make([['meta', 'name=a']])).toThrow(/^clarusjs: head\.tags\[0\]\[1\], the attributes, must be an object such as \{ name: 'description' \}/)
  expect(make([['meta', { content: 3 }]])).toThrow(/^clarusjs: head\.tags\[0\]\[1\]\.content must be a string, or true for an attribute with no value, got 3/)
  expect(make([['script', {}, 5]])).toThrow(/^clarusjs: head\.tags\[0\]\[2\], the content, must be a string, got 5/)
})

test('well-formed tags pass', () => {
  expect(make([['meta', { name: 'description', content: 'Hello' }], ['link', { rel: 'preconnect', href: 'https://x.test', crossorigin: true }], ['script', { type: 'module' }, 'x()']])).not.toThrow()
  expect(make(undefined)).not.toThrow()
})

test('clarusjs check reports the refusal on vite.config.ts', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-2116-'))
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  writeFileSync(resolve(root, 'package.json'), '{ "type": "module" }')
  writeFileSync(resolve(root, 'vite.config.ts'), "import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ head: { tags: [{ name: 'description', content: 'Hello' }] } })] }\n")
  const project = await loadProject(root, { clashes: true })
  expect(project.problems).toEqual([{ file: 'vite.config.ts', message: expect.stringMatching(/^clarusjs: head\.tags\[0\] must be a tag/) }])
}, 30_000) // loads vite.config.ts through Vite: slower on Windows runners

// #2076: a coded compiler error or warning shows its code in the problems panel, linked to the page that explains it
// (codeDescription.href); a lint finding keeps its rule's name as its code, the name a project's lint config uses.
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { loadCompiler } from '../src/compiler.ts'
import { diagnosticsFor } from '../src/plugin/diagnostics.ts'
import { Project } from '../src/project.ts'

async function setup() {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-codes-'))
  mkdirSync(resolve(root, 'src'), { recursive: true })
  const project = new Project(root, await loadCompiler(root, false, () => {}))
  await project.load()
  return { project, file: resolve(root, 'src/a.tscl') }
}

test('a coded compiler error: its code, linked to its page', async () => {
  const { project, file } = await setup()
  const [d] = diagnosticsFor(project, file, '<form [engine]="f"></form>\n')
  expect(d).toMatchObject({ code: 'CL0028', codeDescription: { href: 'https://clarusjs.com/errors/CL0028' }, severity: 1 })
})

test('a coded compiler warning: its code, linked to its page', async () => {
  const { project, file } = await setup()
  const found = diagnosticsFor(project, file, '<p class="note">Saved</p>\n<style scoped>\n  html.dark .note { color: white; }\n</style>\n')
  expect(found.find((d) => d.code === 'CL0078')).toMatchObject({ codeDescription: { href: 'https://clarusjs.com/errors/CL0078' }, severity: 2 })
})

test('a lint finding keeps its rule name as its code', async () => {
  const { project, file } = await setup()
  const found = diagnosticsFor(project, file, '<img src="/a.png" />\n')
  expect(found.find((d) => d.code === 'img-alt')).toBeTruthy()
})

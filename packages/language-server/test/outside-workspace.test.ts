// #2064: found by the second audit sweep (#2071).
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { URI } from 'vscode-uri'
import { loadCompiler } from '../src/compiler.ts'
import { loadFormatter } from '../src/format.ts'
import { diagnosticsFor } from '../src/plugin/diagnostics.ts'
import { pickProject, Project } from '../src/project.ts'
import { references, renameEdits } from '../src/references.ts'
import { tokensOf } from '../src/tokens.ts'

async function setup(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-probe-'))
  for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(resolve(root, p)), { recursive: true }); writeFileSync(resolve(root, p), t) }
  const project = new Project(root, await loadCompiler(root, false, () => {}))
  await project.load()
  return { root, project, at: (p: string) => resolve(root, p) }
}

// ---- verbatim: the LS's lexical scan doesn't know `verbatim` (the compiler shows its content as plain text) ----
const SAMPLE = "@import card from './card.tscl'\n<div>\n  <card />\n  <pre verbatim><code verbatim>\n<card title=\"x\" />\n@if (open) {\n  <p>{{ name }}</p>\n</code></pre>\n</div>\n"

// ---- a file outside every workspace folder (VS Code opened on a single file): the loose project is the server's cwd ----
test('#2064 outside the workspace: a page\'s by-name components come from its own app, not the server\'s working directory', async () => {
  const { at } = await setup({
    'package.json': '{"name":"app"}',
    'src/components/text-field.tscl': '@model value: string = \'\'\n<input [(value)]="value" />\n',
  })
  // As server.ts makes it: `loose = new Project(process.cwd(), compiler)`; a file outside every folder gets its app's
  const loose = new Project(process.cwd(), await loadCompiler(process.cwd(), false, () => {}))
  const project = pickProject([], at('src/pages/index.tscl'), loose, new Map())
  expect(project.root).toBe(at('.').replace(/[\\/]$/, ''))
  const text = '<script lang="ts">let v = state(\'\')</script>\n<text-field [(value)]="v" />\n'
  expect(diagnosticsFor(project, at('src/pages/index.tscl'), text).map((d) => d.message)).toEqual([])
})

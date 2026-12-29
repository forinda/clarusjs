// #2063: found by the second audit sweep (#2071).
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { URI } from 'vscode-uri'
import { loadCompiler } from '../src/compiler.ts'
import { loadFormatter } from '../src/format.ts'
import { diagnosticsFor } from '../src/plugin/diagnostics.ts'
import { Project } from '../src/project.ts'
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

// ---- Format Document in a monorepo app: the monorepo's own Prettier config is ignored ----
test('#2063 monorepo: an app formats with the Prettier config at the trusted folder\'s root (as `prettier --write` does)', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-probe-mono-'))
  writeFileSync(resolve(root, 'package.json'), '{"name":"mono","private":true}')
  writeFileSync(resolve(root, '.prettierrc'), '{"useTabs":true}')
  const plugin = resolve(import.meta.dirname, '../../prettier-plugin')
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(realpathSync(resolve(plugin, 'node_modules/prettier')), resolve(root, 'node_modules/prettier'))
  symlinkSync(plugin, resolve(root, 'node_modules/@clarusjs/prettier-plugin'))
  const app = resolve(root, 'apps/web')
  mkdirSync(resolve(app, 'src'), { recursive: true })
  writeFileSync(resolve(app, 'package.json'), '{"name":"web"}')
  // As server.ts loads it: the app's folder, the workspace folder as the trust boundary (hoisted tools count)
  const format = await loadFormatter(app, true, () => {}, root)
  expect(format).toBeDefined()
  expect(await format!('<section>@if (a) {<p>x</p>}</section>\n', resolve(app, 'src/a.tscl'))).toBe('<section>\n\t@if (a) {\n\t\t<p>x</p>\n\t}\n</section>\n')
}, 30_000)

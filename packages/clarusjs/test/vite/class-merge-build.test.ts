// #825 P6: classMerge names the app's class merger; the built pages' top-level classes go through it, and none of it
// reaches the browser.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs, { type ClarusOptions } from '../../src/vite/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-merge-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const build = async (root: string, options: ClarusOptions) => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(options)] })).buildApp()

test('#825 P6: the built page\'s classes go through the classMerge module; the browser gets none of it', async () => {
  const root = site({
    'src/class-merge.ts': "export default (own: string, passed: string) => own.split(' ').filter((c) => !c.startsWith('MERGED-px-')).concat(passed.split(' ')).join(' ') + ' merged-by-app'\n",
    'src/components/ui-chip.tscl': '<span class="MERGED-px-2 chip">c</span>\n',
    'src/components/ui-tick.tscl': '<script>\n  let n = state(0)\n</script>\n<button type="button" (click)="n++">{{ n }}</button>\n',
    'src/pages/index.tscl': '<main><ui-chip class="MERGED-px-4" /><ui-chip /><ui-tick /></main>\n',
  })
  await build(root, { classMerge: 'src/class-merge.ts' })
  const html = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  expect(html).toMatch(/<span class="chip cl-c-[\w-]+ MERGED-px-4 merged-by-app">c<\/span>/)
  expect(html).toMatch(/<span class="MERGED-px-2 chip cl-c-[\w-]+">c<\/span>/) // none passed: as written
  const js = readdirSync(resolve(root, 'dist/client'), { recursive: true }).map(String).filter((f) => f.endsWith('.js'))
  for (const f of js) expect(readFileSync(resolve(root, 'dist/client', f), 'utf8'), f).not.toContain('merged-by-app')
}, 120_000)

test('#825 P6: a classMerge module with no default function fails the build, rather than merging nothing', async () => {
  const root = site({
    'src/class-merge.ts': 'export const merge = (own: string, passed: string) => `${own} ${passed}`\n',
    'src/pages/index.tscl': '<main>x</main>\n',
  })
  await expect(build(root, { classMerge: 'src/class-merge.ts' })).rejects.toThrow("classMerge: src/class-merge.ts has no default export (a function (own, passed) => string)")
}, 120_000)

// #887 P4: `clarusjs check` parses each file once for its own reads (islands, generated types, icons, the view
// registry, the component walks), sharing that read-only tree. #1747: the lint rules read that tree too. compile()
// parses for itself (it changes its tree), so its calls aren't counted here.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, onTestFinished, test, vi } from 'vitest'

const calls = new Map<string, number>()
vi.mock('../../src/compiler/parse.ts', async (original) => {
  const mod = await original<typeof import('../../src/compiler/parse.ts')>()
  return {
    ...mod,
    parse: (source: string, file: string) => {
      const stack = new Error().stack ?? ''
      if (!/compiler[\\/]index\.ts/.test(stack)) {
        const name = file.replace(/\\/g, '/').replace(/^.*?(src\/)/, '$1')
        calls.set(name, (calls.get(name) ?? 0) + 1)
      }
      return mod.parse(source, file)
    },
  }
})
const { check } = await import('../../src/cli/check.ts')

test('#887 P4, #1747: check parses each file once for its own reads and the lint rules', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-parse-once-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const files: Record<string, string> = {
    'src/components/star-rating.tscl': '<script lang="ts">\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n',
    'src/components/plain-box.tscl': '<div class="box"><slot /></div>\n',
    'src/pages/index.tscl': '<plain-box><star-rating /></plain-box>\n',
  }
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  const result = check({ root, typescript: resolve(import.meta.dirname, '../../node_modules/typescript'), lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics).toEqual([])
  expect(Object.fromEntries(calls)).toEqual({ 'src/components/star-rating.tscl': 1, 'src/components/plain-box.tscl': 1, 'src/pages/index.tscl': 1 })
}, 30_000)

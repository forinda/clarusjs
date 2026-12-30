// The versioned docs guide's shell blocks are typed into a terminal, where a package's own bins (vite,
// clarusjs-docs-versions) aren't on PATH: each line runs them through pnpm exec, npx or a package manager's run.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const page = readFileSync(resolve(import.meta.dirname, '../src/pages/docs-sites/versioned-docs.md'), 'utf8')
const shellBlocks = [...page.matchAll(/^```sh[^\n]*\n([\s\S]*?)^```/gm)].map((m) => m[1]!)

test('every command in a shell block runs a bin through pnpm exec or npx', () => {
  expect(shellBlocks.length).toBeGreaterThan(0)
  const bare = shellBlocks
    .flatMap((block) => block.split('\n'))
    .flatMap((line) => line.split('&&').map((c) => c.trim()))
    .filter((c) => /^(vite|clarusjs-docs-versions)\b/.test(c))
  expect(bare).toEqual([])
})

test('each shell block with a bin sits in a code group with both a pnpm and an npm tab', () => {
  const groups = [...page.matchAll(/^::: code-group sdk\n([\s\S]*?)^:::$/gm)].map((m) => m[1]!)
  const tabs = (g: string) => [...g.matchAll(/^```sh \[(\w+)\]$/gm)].map((m) => m[1])
  const grouped = groups.flatMap((g) => [...g.matchAll(/^```sh[^\n]*\n([\s\S]*?)^```/gm)].map((m) => m[1]!))
  const bins = shellBlocks.filter((b) => /clarusjs-docs-versions|vite /.test(b))
  expect(bins.filter((b) => !grouped.includes(b))).toEqual([])
  const withBins = groups.filter((g) => /clarusjs-docs-versions|vite /.test(g))
  expect(withBins.length).toBeGreaterThan(0)
  expect(withBins.filter((g) => !(tabs(g).includes('pnpm') && tabs(g).includes('npm')))).toEqual([])
})

test('the guide says where clarusjs-docs-versions comes from before it is first used', () => {
  const first = page.indexOf('`clarusjs-docs-versions')
  const source = page.search(/`clarusjs-docs-versions` is a command of the docs theme: `@clarusjs\/theme-docs` installs it/)
  expect(source).toBeGreaterThan(-1)
  expect(source).toBeLessThanOrEqual(first)
})

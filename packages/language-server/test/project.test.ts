// The project index: every .tscl file (and Markdown pages' @import lines), how imports resolve, who imports what.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'

// readFileSync, counted (#1453); it still reads.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  return { ...fs, readFileSync: vi.fn(fs.readFileSync) }
})
import { loadCompiler } from '../src/compiler.ts'
import { Project } from '../src/project.ts'

async function projectOf(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-project-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, path)), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  const compiler = await loadCompiler(root, false, () => {})
  const project = new Project(root, compiler)
  await project.load()
  return { root, project, at: (p: string) => resolve(root, p) }
}

test('indexes .tscl files and Markdown pages under src/pages; skips node_modules, dist and .clarusjs', async () => {
  const { project, at } = await projectOf({
    'src/components/card.tscl': '@input title: string\n<h2>{{ title }}</h2>\n',
    'src/pages/index.tscl': "@import card from '../components/card.tscl'\n<card [title]=\"'x'\" />\n",
    'src/pages/guide.md': "---\ntitle: x\n---\n@import card from '~/components/card.tscl'\n\n# Guide\n",
    'node_modules/x/y.tscl': '<p></p>\n',
    'dist/z.tscl': '<p></p>\n',
    '.clarusjs/w.tscl': '<p></p>\n',
  })
  expect(project.files().sort()).toEqual([at('src/components/card.tscl'), at('src/pages/guide.md'), at('src/pages/index.tscl')])
  expect(project.importersOf(at('src/components/card.tscl')).sort()).toEqual([at('src/pages/guide.md'), at('src/pages/index.tscl')])
  const imp = project.importsOf(at('src/pages/index.tscl'))[0]!
  expect(imp).toMatchObject({ name: 'card', specifier: '../components/card.tscl', target: at('src/components/card.tscl') })
  expect(project.componentAt(at('src/components/card.tscl'))?.inputs.map((i) => i.name)).toEqual(['title'])
})

test('imports resolve: relative, ~/, tsconfig paths, package specifiers', async () => {
  const { project, at } = await projectOf({
    'tsconfig.json': '{ // comments are allowed\n "compilerOptions": { "paths": { "@ui/*": ["./src/ui/*"] } } }',
    'src/ui/button.tscl': '<button></button>\n',
    'node_modules/kit/package.json': JSON.stringify({ name: 'kit', exports: { './*': './*' } }),
    'node_modules/kit/badge.tscl': '<i></i>\n',
    'src/a.tscl': "@import button from '@ui/button.tscl'\n@import badge from 'kit/badge.tscl'\n@import same from '~/ui/button.tscl'\n<p></p>\n",
  })
  expect(project.importsOf(at('src/a.tscl')).map((i) => i.target)).toEqual([at('src/ui/button.tscl'), at('node_modules/kit/badge.tscl'), at('src/ui/button.tscl')])
})

test('a file that stops parsing keeps its last good interface; update and remove keep the index current', async () => {
  const { project, at } = await projectOf({ 'src/card.tscl': '@input title: string\n<h2></h2>\n', 'src/page.tscl': "@import card from './card.tscl'\n<card />\n" })
  project.update(at('src/card.tscl'), '@input title: string\n@input size: number\n<h2>')
  expect(project.componentAt(at('src/card.tscl'))?.inputs.map((i) => i.name)).toEqual(['title']) // <h2> unclosed: last good
  project.update(at('src/card.tscl'), '@input size: number\n<h2></h2>\n')
  expect(project.componentAt(at('src/card.tscl'))?.inputs.map((i) => i.name)).toEqual(['size'])
  project.remove(at('src/page.tscl'))
  expect(project.importersOf(at('src/card.tscl'))).toEqual([])
})

test('the content mapper is configured when the nearest tsconfig.json has a clarusjs contentMappers entry', async () => {
  const { project, at } = await projectOf({
    'tsconfig.json': JSON.stringify({ contentMappers: [{ package: 'clarusjs', extensions: ['.tscl'] }] }),
    'src/a.tscl': '<p></p>\n',
    'other/tsconfig.json': '{}',
    'other/b.tscl': '<p></p>\n',
  })
  expect(project.mapperConfigured(at('src/a.tscl'))).toBe(true)
  expect(project.mapperConfigured(at('other/b.tscl'))).toBe(false)
})

test('#1453: components.json is read once for every file\'s imports, and again after it or the files change', async () => {
  const { root, project, at } = await projectOf({
    '.clarusjs/components.json': JSON.stringify({ names: { 'acme-a': '@acme/ui/a.tscl' } }),
    'src/components/ui-card.tscl': '<p></p>\n',
    'src/pages/a.tscl': '<ui-card />\n',
    'src/pages/b.tscl': '<ui-card />\n',
  })
  const json = resolve(root, '.clarusjs/components.json')
  const reads = () => vi.mocked(readFileSync).mock.calls.filter(([p]) => p === json).length
  const names = () => project.importsOf(at('src/pages/a.tscl')).map((i) => i.name)
  const before = reads()
  for (const file of project.files()) project.importsOf(file)
  expect(names()).toEqual(['acme-a', 'ui-card'])
  expect(reads() - before).toBe(1)
  writeFileSync(json, JSON.stringify({ names: { 'acme-b': '@acme/ui/b.tscl' } }))
  project.forgetConfig() // what the server does when the file changes
  expect(names()).toEqual(['acme-b', 'ui-card'])
  project.update(at('src/components/ui-badge.tscl'), '<i></i>\n')
  expect(names()).toEqual(['acme-b', 'ui-badge', 'ui-card'])
  project.remove(at('src/components/ui-card.tscl'))
  expect(names()).toEqual(['acme-b', 'ui-badge'])
  expect(reads() - before).toBe(4)
})

test('#1765: a default import of a .tscl file in <script> (or <script server>) is indexed as @import is; named, namespace and ?raw ones are not', async () => {
  const page = "<script lang=\"ts\">\n  import Card from '../components/card.tscl'\n  import { x } from './x.tscl'\n  import * as y from './y.tscl'\n  import raw from './z.tscl?raw'\n  import data from './data.ts'\n</script>\n<script server>\n  import Tile from \"~/components/card.tscl\"\n</script>\n<Card />\n"
  const { project, at } = await projectOf({ 'src/components/card.tscl': '<p></p>\n', 'src/pages/index.tscl': page })
  const card = at('src/components/card.tscl')
  const list = project.importsOf(at('src/pages/index.tscl')).filter((i) => i.nameStart >= 0)
  expect(list.map((i) => [i.name, i.specifier, i.target])).toEqual([['Card', '../components/card.tscl', card], ['Tile', '~/components/card.tscl', card]])
  for (const i of list) {
    expect(page.slice(i.nameStart, i.nameStart + i.name.length)).toBe(i.name)
    expect(page.slice(i.start, i.end)).toBe(i.specifier)
  }
  expect(project.importersOf(card)).toEqual([at('src/pages/index.tscl')])
})

test('#1765: a script of 20,000 unclosed and unfinished import lines indexes in well under two seconds', async () => {
  const { project, at } = await projectOf({})
  const body = "  import A from './a.tscl\n  import B from '".concat('x'.repeat(200), '\n').repeat(10_000)
  const t = performance.now()
  project.update(at('big.tscl'), `<script lang="ts">\n${body}</script>\n<A />\n`)
  expect(performance.now() - t).toBeLessThan(2000)
  expect(project.importsOf(at('big.tscl')).filter((i) => i.nameStart >= 0)).toEqual([])
})

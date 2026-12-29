// References and renames: a component's uses across the project; renaming a tag or import name (one file); renaming
// or moving a .tscl file (every @import that resolves to it, Markdown pages included, and the moved file's own).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { URI } from 'vscode-uri'
import { loadCompiler } from '../src/compiler.ts'
import { Project } from '../src/project.ts'
import type { Range } from '@volar/language-service'
import { fileRenameEdits, movedFiles, references, renameEdits, renameRange } from '../src/references.ts'

async function setup(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-refs-'))
  for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(resolve(root, p)), { recursive: true }); writeFileSync(resolve(root, p), t) }
  const project = new Project(root, await loadCompiler(root, false, () => {}))
  await project.load()
  const at = (p: string) => resolve(root, p)
  return { project, at, uri: (p: string) => URI.file(at(p)).toString() }
}
/** Each edit applied to its file's indexed text. */
const apply = (project: Project, edit: { changes?: Record<string, { range: { start: { line: number; character: number }; end: { line: number; character: number } }; newText: string }[]> }) =>
  Object.fromEntries(Object.entries(edit.changes ?? {}).map(([uri, edits]) => {
    const path = URI.parse(uri).fsPath
    let text = project.textOf(path)!
    const lines = () => text.split('\n')
    const off = (p: { line: number; character: number }) => lines().slice(0, p.line).reduce((n, l) => n + l.length + 1, 0) + p.character
    for (const e of [...edits].sort((a, b) => off(b.range.start) - off(a.range.start))) text = text.slice(0, off(e.range.start)) + e.newText + text.slice(off(e.range.end))
    return [path, text]
  }))

const files = {
  'src/components/card.tscl': "@import badge from './badge.tscl'\n<div><badge /></div>\n",
  'src/components/badge.tscl': '<i></i>\n',
  'src/pages/index.tscl': "@import card from '../components/card.tscl'\n<card></card>\n<card />\n",
  'src/pages/about.tscl': "@import Tile from '~/components/card.tscl'\n<Tile />\n",
  'src/pages/guide.md': "---\ntitle: G\n---\n@import card from '../components/card.tscl'\n\n<card />\n",
}

test('references: the component\'s tags in every file importing it (whatever its name there), and the import lines', async () => {
  const { project, at } = await setup(files)
  const text = project.textOf(at('src/pages/index.tscl'))!
  const found = references(project, at('src/pages/index.tscl'), text, text.indexOf('<card') + 2)
  const where = found.map((l) => `${URI.parse(l.uri).fsPath.slice(at('src').length + 1)}:${l.range.start.line}`)
  expect(where.sort()).toEqual(['pages/about.tscl:0', 'pages/about.tscl:1', 'pages/guide.md:3', 'pages/guide.md:5', 'pages/index.tscl:0', 'pages/index.tscl:1', 'pages/index.tscl:1', 'pages/index.tscl:2'])
})

test('rename a tag or import name: that file\'s import name and tags only', async () => {
  const { project, at, uri } = await setup(files)
  const text = project.textOf(at('src/pages/index.tscl'))!
  const edit = renameEdits(project, at('src/pages/index.tscl'), text, text.indexOf('<card') + 2, 'panel')!
  expect(Object.keys(edit.changes!)).toEqual([uri('src/pages/index.tscl')])
  expect(apply(project, edit)[at('src/pages/index.tscl')]).toBe("@import panel from '../components/card.tscl'\n<panel></panel>\n<panel />\n")
})

test('rename/move a file: importers\' specifiers follow (relative recomputed, ~/ kept as ~/, Markdown too), and its own relative imports', async () => {
  const { project, at } = await setup(files)
  const edit = fileRenameEdits([project], [[at('src/components/card.tscl'), at('src/ui/panels/card.tscl')]])
  const after = apply(project, edit)
  expect(after[at('src/pages/index.tscl')]).toContain("@import card from '../ui/panels/card.tscl'")
  expect(after[at('src/pages/about.tscl')]).toContain("@import Tile from '~/ui/panels/card.tscl'")
  expect(after[at('src/pages/guide.md')]).toContain("@import card from '../ui/panels/card.tscl'")
  expect(after[at('src/components/card.tscl')]).toContain("@import badge from '../../components/badge.tscl'") // the moved file's own
})

test('kebab tags: <my-card> for @import MyCard (or myCard) is a reference, found from the tag or the import', async () => {
  const { project, at } = await setup({ ...files, 'src/pages/kebab.tscl': "@import MyCard from '../components/card.tscl'\n<my-card></my-card>\n<my-card />\n" })
  const text = project.textOf(at('src/pages/kebab.tscl'))!
  const found = references(project, at('src/pages/kebab.tscl'), text, text.indexOf('<my-card') + 2)
  const here = found.filter((l) => URI.parse(l.uri).fsPath.endsWith('kebab.tscl')).map((l) => `${l.range.start.line}:${l.range.start.character}-${l.range.end.character}`)
  expect(here.sort()).toEqual(['0:8-14', '1:1-8', '1:11-18', '2:1-8'])
})

test('kebab tags: renaming MyCard to MyTile renames <my-card> to <my-tile> and keeps <MyCard> as written', async () => {
  const { project, at } = await setup({ ...files, 'src/pages/kebab.tscl': "@import MyCard from '../components/card.tscl'\n<my-card />\n<MyCard />\n" })
  const text = project.textOf(at('src/pages/kebab.tscl'))!
  const out = apply(project, renameEdits(project, at('src/pages/kebab.tscl'), text, text.indexOf('<my-card') + 2, 'MyTile')!)
  expect(out[at('src/pages/kebab.tscl')]).toBe("@import MyTile from '../components/card.tscl'\n<my-tile />\n<MyTile />\n")
})

// #878 / #879: components used by name (#458) have no @import line, so no name or specifier range.
const byName = {
  'src/components/info-box.tscl': '<aside></aside>\n',
  'src/pages/home.tscl': "@import card from '../components/card.tscl'\n<info-box />\n<card />\n",
  'src/pages/faq.tscl': '<p>x</p>\n<info-box></info-box>\n',
}
const negative = (l: { range: Range }) => l.range.start.character < 0 || l.range.end.character < 0 || l.range.start.line < 0

test('#879 moving a page that uses a component by name: no edit at -1, its text intact', async () => {
  const { project, at } = await setup({ ...files, ...byName })
  const edit = fileRenameEdits([project], [[at('src/pages/home.tscl'), at('src/pages/deep/home.tscl')]])
  const edits = Object.values(edit.changes ?? {}).flat()
  expect(edits.filter(negative)).toEqual([])
  expect(apply(project, edit)[at('src/pages/home.tscl')]).toBe("@import card from '../../components/card.tscl'\n<info-box />\n<card />\n")
})

test('#879 moving a component used by name: no edit at -1 in the files using it', async () => {
  const { project, at } = await setup({ ...files, ...byName })
  const edit = fileRenameEdits([project], [[at('src/components/info-box.tscl'), at('src/components/note-box.tscl')]])
  expect(Object.values(edit.changes ?? {}).flat().filter(negative)).toEqual([])
})

test('#878 references on a by-name tag: its tags in every file using it, no negative ranges', async () => {
  const { project, at } = await setup({ ...files, ...byName })
  const text = project.textOf(at('src/pages/home.tscl'))!
  const found = references(project, at('src/pages/home.tscl'), text, text.indexOf('<info-box') + 2)
  expect(found.filter(negative)).toEqual([])
  expect(found.map((l) => `${URI.parse(l.uri).fsPath.slice(at('src').length + 1)}:${l.range.start.line}:${l.range.start.character}`).sort()).toEqual(['pages/faq.tscl:1:1', 'pages/faq.tscl:1:12', 'pages/home.tscl:1:1'])
})

test('#878 a cursor at the start of a file is not on a by-name component\'s (missing) import name', async () => {
  const { project, at } = await setup({ ...files, ...byName })
  const text = project.textOf(at('src/pages/faq.tscl'))!
  expect(references(project, at('src/pages/faq.tscl'), text, 0)).toEqual([])
  expect(renameRange(project, at('src/pages/faq.tscl'), text, 0)).toBeUndefined()
  expect(renameEdits(project, at('src/pages/faq.tscl'), text, 0, 'x')).toBeUndefined()
})

test('#878 renaming a by-name tag is refused: its name is its file\'s, and a new name would not resolve', async () => {
  const { project, at } = await setup({ ...files, ...byName })
  const text = project.textOf(at('src/pages/faq.tscl'))!
  const offset = text.indexOf('<info-box') + 2
  expect(renameRange(project, at('src/pages/faq.tscl'), text, offset)).toBeUndefined()
  expect(renameEdits(project, at('src/pages/faq.tscl'), text, offset, 'x')).toBeUndefined()
})

test('review #1471: a tag that an explicit import names (InfoBox → <info-box>) is that import\'s, not the by-name component\'s', async () => {
  const { project, at } = await setup({ ...files, ...byName, 'src/pages/other.tscl': "@import InfoBox from '../components/card.tscl'\n<info-box />\n" })
  const text = project.textOf(at('src/pages/faq.tscl'))!
  const found = references(project, at('src/pages/faq.tscl'), text, text.indexOf('<info-box') + 2)
  expect(found.map((l) => URI.parse(l.uri).fsPath.slice(at('src').length + 1)).filter((f) => f === 'pages/other.tscl')).toEqual([])
  expect(project.importsOf(at('src/pages/other.tscl')).filter((i) => i.target === at('src/components/info-box.tscl'))).toEqual([])
})

test('#1765: a script import of a .tscl file is renamed with its tags, and its path follows a move', async () => {
  const page = "<script lang=\"ts\">\n  import Card from '../components/card.tscl'\n</script>\n<Card />\n<card />\n"
  const { project, at } = await setup({ ...files, 'src/pages/script.tscl': page })
  const out = apply(project, renameEdits(project, at('src/pages/script.tscl'), page, page.indexOf('<Card') + 2, 'Panel')!)
  expect(out[at('src/pages/script.tscl')]).toBe("<script lang=\"ts\">\n  import Panel from '../components/card.tscl'\n</script>\n<Panel />\n<card />\n")
  const moved = apply(project, fileRenameEdits([project], [[at('src/components/card.tscl'), at('src/ui/card.tscl')]]))
  expect(moved[at('src/pages/script.tscl')]).toContain("import Card from '../ui/card.tscl'")
})

test('#879·2 review: references reach every app of a monorepo that imports the shared component', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-refs-mono-'))
  const tree = {
    'shared/card.tscl': '<div></div>\n',
    'apps/web/package.json': '{}', 'apps/web/src/pages/index.tscl': "@import card from '../../../../shared/card.tscl'\n<card />\n",
    'apps/docs/package.json': '{}', 'apps/docs/src/pages/index.tscl': "@import card from '../../../../shared/card.tscl'\n<card />\n",
  }
  for (const [p, t] of Object.entries(tree)) { mkdirSync(dirname(resolve(root, p)), { recursive: true }); writeFileSync(resolve(root, p), t) }
  const compiler = await loadCompiler(root, false, () => {})
  const web = new Project(resolve(root, 'apps/web'), compiler)
  const docs = new Project(resolve(root, 'apps/docs'), compiler)
  await web.load(); await docs.load()
  const page = resolve(root, 'apps/web/src/pages/index.tscl')
  const text = tree['apps/web/src/pages/index.tscl']
  const found = references(web, page, text, text.indexOf('<card') + 2, [web, docs])
  expect(new Set(found.map((l) => URI.parse(l.uri).fsPath))).toEqual(new Set([page, resolve(root, 'apps/docs/src/pages/index.tscl')]))
  expect(found).toHaveLength(4) // each app's import name and tag
})

test('#2062 review: a folder named like a Markdown page (components.md/) moves its files', async () => {
  const { project, at } = await setup({
    'src/components.md/card.tscl': '<p>card</p>\n',
    'src/pages/index.tscl': "@import card from '../components.md/card.tscl'\n<card />\n",
  })
  const edit = fileRenameEdits([project], movedFiles([project], [[at('src/components.md'), at('src/ui')]]))
  expect(apply(project, edit)[at('src/pages/index.tscl')]).toContain("from '../ui/card.tscl'")
})

test('#2062 review: a file the folder holds that isn\'t indexed (data.json) moves with it: the import into it stays', async () => {
  const { project, at } = await setup({
    'src/components/card.tscl': "@import data from './data.json'\n<p>{{ data.x }}</p>\n",
    'src/components/data.json': '{"x":1}',
    'src/pages/index.tscl': "@import card from '../components/card.tscl'\n<card />\n",
  })
  const edit = fileRenameEdits([project], movedFiles([project], [[at('src/components'), at('src/ui')]]))
  const out = apply(project, edit)
  expect(out[at('src/pages/index.tscl')]).toContain("from '../ui/card.tscl'")
  expect(out[at('src/components/card.tscl')]).toBeUndefined() // ./data.json still reaches it
})

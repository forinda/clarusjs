// #878 P3/P4: renaming a component's prop renames its declaration, its reads in the component and the attribute
// wherever the component is used, from any of them; nothing else (text, a static class, a string) changes.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { URI } from 'vscode-uri'
import { loadCompiler } from '../src/compiler.ts'
import { Project } from '../src/project.ts'
import { propAt, propRenameEdits } from '../src/props.ts'

async function setup(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-props-'))
  for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(resolve(root, p)), { recursive: true }); writeFileSync(resolve(root, p), t) }
  const project = new Project(root, await loadCompiler(root, false, () => {}))
  await project.load()
  const at = (p: string) => resolve(root, p)
  /** Rename at the n-th `needle` in `file`, and every file's text after the edits. */
  const rename = (file: string, needle: string, newName: string, nth = 0) => {
    const text = project.textOf(at(file))!
    let offset = -1
    for (let i = 0; i <= nth; i++) offset = text.indexOf(needle, offset + 1)
    const prop = propAt(project, at(file), text, offset + needle.length - 1) // in the name, at the needle's end
    if (!prop) return undefined
    const edit = propRenameEdits([project], prop, newName, { path: at(file), text })!
    return Object.fromEntries(Object.entries(edit.changes ?? {}).map(([uri, edits]) => {
      const path = URI.parse(uri).fsPath
      let t = project.textOf(path)!
      const off = (p: { line: number; character: number }) => t.split('\n').slice(0, p.line).reduce((n, l) => n + l.length + 1, 0) + p.character
      for (const e of [...edits].sort((a, b) => off(b.range.start) - off(a.range.start))) t = t.slice(0, off(e.range.start)) + e.newText + t.slice(off(e.range.end))
      return [path.slice(root.length + 1), t]
    }))
  }
  return { rename }
}

const card = `<script lang="ts">
  const props = defProps<{ name: string; age: number }>()
  const upper = () => props.name.toUpperCase() + 'name'
</script>
<div class="name">
  <h2>{{ props.name }}</h2>
  name: {{ upper() }}
</div>
`
const files = {
  'src/components/user-card.tscl': card,
  'src/pages/index.tscl': "@import userCard from '../components/user-card.tscl'\n<main>\n  <user-card [name]=\"'Ada'\" [age]=\"3\" />\n  <userCard name=\"static\" />\n</main>\n",
  'src/pages/auto.tscl': '<main><user-card [name]="\'x\'" title="name" /></main>\n',
}

test('#878 P3: a defProps<T>() prop, from its key, a read or a call site: the key, props.name, and each place that sets it', async () => {
  const { rename } = await setup(files)
  const expected = {
    'src/components/user-card.tscl': card.replace('{ name: string', '{ title: string').replaceAll('props.name', 'props.title'),
    'src/pages/index.tscl': files['src/pages/index.tscl'].replace('[name]', '[title]').replace(' name="static"', ' title="static"'),
    'src/pages/auto.tscl': files['src/pages/auto.tscl'].replace('[name]', '[title]'),
  }
  expect(rename('src/components/user-card.tscl', '{ name', 'title')).toEqual(expected)
  expect(rename('src/components/user-card.tscl', 'props.name', 'title', 1)).toEqual(expected)
  expect(rename('src/pages/index.tscl', '[name', 'title')).toEqual(expected)
  // not a prop: the class, the text, a string
  expect(rename('src/components/user-card.tscl', '"name"', 'title')).toBeUndefined()
})

test('#878 P4: an @input, from a read of its local: the declaration stays a declaration (no "heading: renamed")', async () => {
  const box = '@input heading: string\n<section>\n  <h1 [title]="heading">{{ heading }}</h1>\n  @if (heading) { <p>heading</p> }\n</section>\n'
  const { rename } = await setup({ 'src/components/dir-box.tscl': box, 'src/pages/index.tscl': "@import dirBox from '../components/dir-box.tscl'\n<dir-box [heading]=\"'Hi'\" />\n" })
  expect(rename('src/components/dir-box.tscl', '{{ heading', 'label')).toEqual({
    'src/components/dir-box.tscl': '@input label: string\n<section>\n  <h1 [title]="label">{{ label }}</h1>\n  @if (label) { <p>heading</p> }\n</section>\n',
    'src/pages/index.tscl': "@import dirBox from '../components/dir-box.tscl'\n<dir-box [label]=\"'Hi'\" />\n",
  })
})

test('#878 P4: a destructured prop (const { title } = defProps<T>()): its key and the pattern together, so it still reads the prop', async () => {
  const box = '<script lang="ts">\n  const { title } = defProps<{ title: string }>()\n</script>\n<p>{{ title }}</p>\n'
  const { rename } = await setup({ 'src/components/dest-box.tscl': box })
  expect(rename('src/components/dest-box.tscl', '{{ title', 'label')).toEqual({
    'src/components/dest-box.tscl': '<script lang="ts">\n  const { label } = defProps<{ label: string }>()\n</script>\n<p>{{ label }}</p>\n',
  })
})

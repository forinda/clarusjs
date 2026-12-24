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
    const edit = propRenameEdits([project], prop, newName, { path: at(file), text })
    if (!edit) return undefined
    return Object.fromEntries(Object.entries(edit.changes ?? {}).map(([uri, edits]) => {
      const path = URI.parse(uri).fsPath
      let t = project.textOf(path)!
      const off = (p: { line: number; character: number }) => t.split('\n').slice(0, p.line).reduce((n, l) => n + l.length + 1, 0) + p.character
      for (const e of [...edits].sort((a, b) => off(b.range.start) - off(a.range.start))) t = t.slice(0, off(e.range.start)) + e.newText + t.slice(off(e.range.end))
      return [path.slice(root.length + 1), t]
    }))
  }
  return { rename, project, at }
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

test('#878 review: a script\'s strings, regular expressions and template text keep the name; shorthand, computed and default keys follow the prop', async () => {
  const box = `<script lang="ts">
  const props = defProps<{ 'name'?: string }>(() => ({ name: 'Ada' }))
  const tag = \`name: \${props.name}\`
  const hit = /name/.test(props['name'] ?? '')
  const json = () => JSON.stringify({ name: props.name, other: 'name' })
</script>
<p>{{ tag }} {{ hit }} {{ props["name"] }}</p>
`
  const { rename } = await setup({ 'src/components/name-box.tscl': box })
  expect(rename('src/components/name-box.tscl', "'name", 'title')).toEqual({
    'src/components/name-box.tscl': `<script lang="ts">
  const props = defProps<{ 'title'?: string }>(() => ({ title: 'Ada' }))
  const tag = \`name: \${props.title}\`
  const hit = /name/.test(props['title'] ?? '')
  const json = () => JSON.stringify({ name: props.title, other: 'name' })
</script>
<p>{{ tag }} {{ hit }} {{ props["title"] }}</p>
`,
  })
})

test('#878 review: an @input read as a shorthand property keeps its key ({ name } becomes { name: label })', async () => {
  const box = '@input name: string\n<script>\n  const json = JSON.stringify({ name })\n</script>\n<p>{{ json }}</p>\n'
  const { rename } = await setup({ 'src/components/json-box.tscl': box })
  expect(rename('src/components/json-box.tscl', '@input name', 'label')).toEqual({
    'src/components/json-box.tscl': '@input label: string\n<script>\n  const json = JSON.stringify({ name: label })\n</script>\n<p>{{ json }}</p>\n',
  })
})

test('#878 review: data-testid on a component that has a data prop names no prop', async () => {
  const { rename } = await setup({
    'src/components/data-box.tscl': '@input data: string\n<p>{{ data }}</p>\n',
    'src/pages/index.tscl': "@import dataBox from '../components/data-box.tscl'\n<data-box data-testid=\"x\" [data]=\"'y'\" />\n",
  })
  expect(rename('src/pages/index.tscl', ' data', 'info')).toBeUndefined()
  expect(Object.keys(rename('src/pages/index.tscl', '[data', 'info')!)).toHaveLength(2)
})

test('#878 review: a name declared again in the component (a parameter, a local) declines the rename rather than renaming the wrong one', async () => {
  const box = `<script lang="ts">
  const props = defProps<{ name: string }>()
  function format(props: { name: string }) { return props.name }
</script>
<p>{{ format(props) }}</p>
`
  const { rename } = await setup({ 'src/components/fmt-box.tscl': box, 'src/components/item-box.tscl': '@input item: string\n@for (item of [1]; track item) { <i>{{ item }}</i> }\n' })
  expect(rename('src/components/fmt-box.tscl', '{ name', 'title')).toBeUndefined()
  expect(rename('src/components/item-box.tscl', '@input item', 'thing')).toBeUndefined()
})

test('#878 review: the component\'s text is the open buffer\'s, and a parse that isn\'t this text\'s declines', async () => {
  const { project, at } = await setup({
    'src/components/user-card.tscl': card,
    'src/pages/index.tscl': files['src/pages/index.tscl'],
  })
  const page = project.textOf(at('src/pages/index.tscl'))!
  const prop = propAt(project, at('src/pages/index.tscl'), page, page.indexOf('[name') + 2)!
  // edited before the declaration in a way that doesn't parse: the last good parse's offsets aren't this text's
  project.update(at('src/components/user-card.tscl'), '@if (\n' + card)
  expect(propRenameEdits([project], prop, 'title', { path: at('src/pages/index.tscl'), text: page })).toBeUndefined()
})

test('#878 review: the component\'s project is the one holding its text, not the first that would read it from disk', async () => {
  const { project, at } = await setup({ 'src/components/user-card.tscl': card })
  const other = new Project(mkdtempSync(resolve(tmpdir(), 'cl-ls-other-')), await loadCompiler(tmpdir(), false, () => {}))
  const buffer = '\n\n' + card // the open buffer: two lines more than the disk copy
  project.update(at('src/components/user-card.tscl'), buffer)
  const prop = propAt(project, at('src/components/user-card.tscl'), buffer, buffer.indexOf('{ name') + 3)!
  const edit = propRenameEdits([other, project], prop, 'title', { path: '/elsewhere.tscl', text: '' })!
  const lines = Object.values(edit.changes!)[0]!.map((e) => e.range.start.line)
  expect(lines[0]).toBe(3) // the declaration, in the buffer (line 1 on disk)
})

test('#878 review 2: a division after count++ is a read, an argument between commas isn\'t a shorthand, and a parameter\'s default reading props doesn\'t decline', async () => {
  const box = `@input divisor: number
<script>
  let count = 1
  const ratio = count++ / divisor
  const top = Math.max(1, divisor, 2)
  const list = [divisor, 3]
</script>
<p>{{ ratio }} {{ top }} {{ list }}</p>
`
  const card2 = `<script lang="ts">
  const props = defProps<{ name: string }>()
  function format(value = props.name, n: number = 1) { return value + n }
  const shout = (v: string = props.name) => v
</script>
<p>{{ format() }} {{ shout() }}</p>
`
  const { rename } = await setup({ 'src/components/ratio-box.tscl': box, 'src/components/fmt2-box.tscl': card2 })
  expect(rename('src/components/ratio-box.tscl', '@input divisor', 'denominator')).toEqual({
    'src/components/ratio-box.tscl': box.replaceAll('divisor', 'denominator'),
  })
  expect(rename('src/components/fmt2-box.tscl', '{ name', 'title')).toEqual({
    'src/components/fmt2-box.tscl': card2.replace('{ name', '{ title').replaceAll('props.name', 'props.title'),
  })
})

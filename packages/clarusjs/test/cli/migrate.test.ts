// clarusjs migrate: directives into the script form. Each case must compile and render as the original did.
import { expect, test } from 'vitest'
import { compile, parse } from '../../src/compiler/index.ts'
import { migrate } from '../../src/cli/migrate.ts'
import { importCode } from '../helpers.ts'

let n = 0
const render = async (src: string, props: object) => (await importCode(compile(src, { file: 'c.tscl', target: 'server', clientUrl: '/c.js' }).code, `migrate-${n++}`)).render(props)
const same = async (src: string, props: object) => {
  const { code } = migrate(src, 'c.tscl')
  expect(code).not.toMatch(/^@(input|model|event|type|interface) /m)
  expect(await render(code, props)).toBe(await render(src, props))
  return code
}

test('a static component: inputs with docs and defaults become props(), reads become props.name', async () => {
  const src = "{{-- A badge. --}}\n/** What it says. */\n@input label: string\n@input tone: 'a' | 'b' = 'a'\n\n<span [data-tone]=\"tone\">{{ label }}</span>\n"
  const code = await same(src, { label: 'Hi' })
  expect(code).toBe("{{-- A badge. --}}\n<script lang=\"ts\">\n  const props = defProps<{\n    /** What it says. */\n    label: string\n    tone?: 'a' | 'b'\n  }>(() => ({ tone: 'a' }))\n</script>\n\n<span [data-tone]=\"props.tone\">{{ props.label }}</span>\n")
  expect(compile(code, { file: 'c.tscl', target: 'client' }).code.trim()).toBe('export {}') // still static
})

test('shadowing: a loop item, a slot parameter and a function parameter named like an input stay as they are', async () => {
  const src = "@input item: string\n@input list: string[]\n<script>\n  const f = (item) => item + '!'\n  const g = () => f(item)\n  let n = state(0)\n</script>\n<div>\n<p>{{ g() }}</p>\n@for (item of list; track item) { <i>{{ item }}</i> }\n</div>\n"
  const code = await same(src, { item: 'x', list: ['a', 'b'] })
  expect(code).toContain("const f = (item) => item + '!'")
  expect(code).toContain('const g = () => f(props.item)')
  expect(code).toContain('@for (item of props.list; track item) { <i>{{ item }}</i> }')
})

test('a shorthand property, a member name and an object key named like an input', async () => {
  const src = "@input name: string\n<script>\n  const o = () => ({ name, other: { name: 1 }.name })\n  let n = state(0)\n</script>\n<p>{{ o().name }}</p>\n"
  const code = await same(src, { name: 'Ada' })
  expect(code).toContain('({ name: props.name, other: { name: 1 }.name })')
})

test('a model, events, @type and @import type move to the script; the script becomes TypeScript after its imports', () => {
  const src = "@import type { Item } from './types.ts'\n@type Size = 'sm' | 'lg'\n/** Open or not. */\n@model open: boolean = false\n@event pick: Item\n@input size: Size = 'sm'\n<script>\n  import { thing } from './thing.ts'\n  function go() { open = !open; emit('pick', thing) }\n</script>\n<button (click)=\"go()\">{{ size }}</button>\n"
  const { code, notes } = migrate(src, 'c.tscl')
  expect(code).toBe("<script lang=\"ts\">\n  import { thing } from './thing.ts'\n  import type { Item } from './types.ts'\n  type Size = 'sm' | 'lg'\n  const props = defProps<{\n    size?: Size\n  }>(() => ({ size: 'sm' }))\n  /** Open or not. */\n  let open = defModel<boolean>(() => false)\n  const emit = defEvents<{ pick: Item }>()\n  function go() { open = !open; emit('pick', thing) }\n</script>\n<button (click)=\"go()\">{{ props.size }}</button>\n")
  expect(notes.join('\n')).toMatch(/now TypeScript/)
  expect(() => compile(code, { file: 'c.tscl', target: 'client' })).not.toThrow()
})

test('nothing to move: unchanged; an @context is kept, and said so', () => {
  expect(migrate('<p>hi</p>\n', 'c.tscl')).toEqual({ code: '<p>hi</p>\n', notes: [] })
  const { code, notes } = migrate('@context tabs: string\n@input a: string\n<p>{{ tabs }}{{ a }}</p>\n', 'c.tscl')
  expect(code).toContain('@context tabs: string')
  expect(notes.join('\n')).toMatch(/@context tabs kept/)
})

test('a static component\'s @import { … } moves into the script; a template comment before an input becomes its doc', () => {
  const src = "{{-- A footer. --}}\n@import type { Config } from '../nav.ts'\n@input config: Config\n@import { editHref, pager } from '../nav.ts'\n{{-- The page's own route. --}}\n@input source: string = ''\n\n<footer>{{ editHref(config, source) }}{{ pager(source) }}</footer>\n"
  const { code } = migrate(src, 'c.tscl')
  expect(code).toBe("{{-- A footer. --}}\n<script lang=\"ts\">\n  import { editHref, pager } from '../nav.ts'\n  import type { Config } from '../nav.ts'\n  const props = defProps<{\n    config: Config\n    /** The page's own route. */\n    source?: string\n  }>(() => ({ source: '' }))\n</script>\n\n<footer>{{ editHref(props.config, props.source) }}{{ pager(props.source) }}</footer>\n")
})

test('in an island, @import { … } data stays a directive (a script import would ship to the browser), and says so', () => {
  const src = "@import { rows } from './data.ts'\n@input title: string\n<script>\n  let n = state(0)\n</script>\n<p>{{ title }} {{ rows.length }} {{ n }}</p>\n"
  const { code, notes } = migrate(src, 'c.tscl')
  expect(code).toContain("@import { rows } from './data.ts'")
  expect(code).not.toMatch(/^\s*import \{ rows \}/m)
  expect(notes.join('\n')).toMatch(/@import \{ rows \}.*kept/)
})

test('#734: a component with a JavaScript <script> stays JavaScript: its directives become the factories typed with JSDoc', () => {
  const src = `/** The person's name. */
@input name: string
@input age: number = 0
/** Whether the details show. */
@model open: boolean = false
@event pick: string
<script>
  const label = () => name + ' (' + age + ')'
</script>
<button (click)="open = !open; emit('pick', name)">{{ label() }}</button>
`
  const { code, notes } = migrate(src, 'card.tscl')
  expect(code).toContain('<script>\n')
  expect(code).not.toContain('lang="ts"')
  expect(code).toContain(`  /**
   * @typedef {object} Props
   * @property {string} name - The person's name.
   * @property {number} [age]
   */
  /** @type {Props} */
  const props = defProps(() => ({ age: 0 }))`)
  expect(code).toContain(`  /**
   * Whether the details show.
   * @type {boolean}
   */
  let open = defModel(() => false)`)
  expect(code).toContain('  /** @type {{ pick: string }} */\n  const emit = defEvents()')
  expect(code).toContain("const label = () => props.name + ' (' + props.age + ')'")
  expect(notes.join('\n')).not.toMatch(/TypeScript/)
  // The result declares the same API
  const before = parse(src, 'card.tscl'), after = parse(code, 'card.tscl')
  expect(after.inputs.map((i) => [i.name, i.type, i.default ?? null, i.model ?? false, i.doc ?? null])).toEqual(before.inputs.map((i) => [i.name, i.type, i.default ?? null, i.model ?? false, i.doc ?? null]))
  expect(after.events.map((e) => [e.name, e.type])).toEqual(before.events.map((e) => [e.name, e.type]))
})

test('review (#749): a type with */ stays TypeScript; an existing Props typedef gets a generated name beside it', () => {
  const terminator = migrate(`@input end: '*/' = '*/'\n<script>\n  let n = state(0)\n</script>\n<p>{{ end }} {{ n }}</p>\n`, 'a.tscl')
  expect(terminator.code).toContain('<script lang="ts">')
  expect(terminator.notes.join('\n')).toMatch(/\*\/.*TypeScript/)
  const clash = migrate(`@input user: string\n<script>\n  /** @typedef {{ x: number }} Props */\n  /** @type {Props} */\n  const point = { x: 1 }\n</script>\n<p>{{ user }} {{ point.x }}</p>\n`, 'b.tscl')
  expect(parse(clash.code, 'b.tscl').inputs.map((i) => [i.name, i.type])).toEqual([['user', 'string']])
  expect(clash.code).toMatch(/@typedef \{object\} (?!Props\b)\w+/)
})

// #810: several root elements are wrapped in a <div> (a root <fragment> becomes one), and the notes say so.
test('several roots: wrapped in a <div>, with a note; a root <fragment> becomes a <div>', () => {
  expect(migrate('<h2>a</h2>\n<p>b</p>\n', 'src/components/x.tscl')).toEqual({ code: '<div>\n<h2>a</h2>\n<p>b</p>\n</div>\n', notes: ['src/components/x.tscl: wrapped several root elements in a <div>: check the layout'] })
  expect(migrate('<fragment>\n  <h2>a</h2>\n</fragment>\n', 'src/components/x.tscl').code).toBe('<div>\n  <h2>a</h2>\n</div>\n')
  // #809 review: a comment after the <fragment> stays after its (renamed) closing tag.
  expect(migrate('<fragment>\n  <h2>a</h2>\n</fragment>\n{{-- note --}}\n', 'src/components/x.tscl').code).toBe('<div>\n  <h2>a</h2>\n</div>\n{{-- note --}}\n')
  // …and a declaration after it (migrated to the script form, the <div> intact), with </fragment > closing it.
  const declared = migrate('<fragment><p>{{ a }}</p></fragment >\n@input a: string\n', 'src/components/x.tscl').code
  expect(declared).toMatch(/^<div><p>\{\{ props\.a \}\}<\/p><\/div>/m)
  expect(declared).not.toContain('fragment')
})

test('several roots and directives: both migrated; a <script> between the roots stays outside the <div>', () => {
  const { code } = migrate('@input a: string = "A"\n<h2>{{ a }}</h2>\n<script>\n  let n = state(0)\n</script>\n<p>{{ n }}</p>\n', 'src/components/x.tscl')
  expect(code).not.toMatch(/^@input/m)
  expect(code).toMatch(/<\/script>\n<div>\n<h2>\{\{ props\.a \}\}<\/h2>\n<p>\{\{ n \}\}<\/p>\n<\/div>\n$/)
})

test('pages and one root: left as they are', () => {
  expect(migrate('<h2>a</h2>\n<p>b</p>\n', 'src/pages/x.tscl')).toEqual({ code: '<h2>a</h2>\n<p>b</p>\n', notes: [] })
  expect(migrate('<div><h2>a</h2></div>\n', 'src/components/x.tscl')).toEqual({ code: '<div><h2>a</h2></div>\n', notes: [] })
})

test('#810 review: wrapping roots with :scope in a <style scoped> says :scope is now the <div>', () => {
  const { notes } = migrate('<h1 class="t">a</h1>\n<p>b</p>\n<style scoped>\n  :scope.t { color: red }\n</style>\n', 'src/components/x.tscl')
  expect(notes).toContain('src/components/x.tscl: its <style scoped> uses :scope, now the new <div>: write :scope.x as .x')
})

test('#944: a script with the old factory names gets the new ones; only the factory calls change', async () => {
  const src = `<script lang="ts">
  import { themeKey } from './keys.ts'
  const props = props<{ title: string }>()
  let value = model<string>(() => '')
  const emit = events<{ go: string }>()
  const theme = context(themeKey, () => 'light')
  const model2 = { props: (x: string) => x }
  const shout = () => model2.props(props.title) + 'props()'
</script>
<p (click)="emit('go', value)">{{ shout() }} {{ theme }}</p>
`
  const { code, notes } = migrate(src, 'c.tscl')
  expect(code).toBe(src.replace('props<', 'defProps<').replace('model<', 'defModel<').replace('events<', 'defEvents<').replace('context(themeKey', 'defContext(themeKey'))
  expect(notes).toEqual([])
  expect(compile(code, { file: 'c.tscl', target: 'server', clientUrl: '/c.js' }).warnings).toEqual([])
  expect(migrate(code, 'c.tscl')).toEqual({ code, notes: [] }) // idempotent
})

test('#944: a script that declares a new name itself keeps that factory\'s old name, and says so', () => {
  const src = "<script lang=\"ts\">\n  import { defProps } from './t.ts'\n  const props = props<{ a: string }>()\n  const emit = events<{ go: string }>()\n</script>\n<p (click)=\"emit('go', defProps)\">{{ props.a }}</p>\n"
  const { code, notes } = migrate(src, 'c.tscl')
  expect(code).toContain('const props = props<{ a: string }>()')
  expect(code).toContain('const emit = defEvents<{ go: string }>()')
  expect(notes.join('\n')).toMatch(/c\.tscl: the script declares its own defProps.*props\(\) left as it is/)
})

test('#1048: TypeScript in the template (x!, as) moves with its reads, and the result compiles', () => {
  const old = "@input user: { name: string } | null\n<script>\n  let t = state('')\n</script>\n<p (click)=\"t = ($event.target as HTMLElement).id\">{{ user!.name }}{{ t }}</p>\n"
  const { code } = migrate(old, 'src/components/user-name.tscl')
  expect(code).toContain('{{ props.user!.name }}')
  expect(code).toContain('($event.target as HTMLElement).id')
  expect(compile(code, { file: 'user-name.tscl', target: 'client' }).code).not.toContain(' as HTMLElement')
})

test('an island @for item or alias named __cl_… is renamed (its warning becomes an error in the next minor)', () => {
  const source = `<script>
  let rows = state([1, 2])
</script>
<ul>
  @for (__cl_row of rows; track __cl_row; let __cl_n = $index) {
    <li (click)="rows = [...rows, __cl_row]">{{ __cl_n }}: {{ __cl_row }}</li>
  }
</ul>
`
  const { code, notes } = migrate(source, 'list.tscl')
  expect(code).not.toContain('__cl_')
  expect(code).toContain('@for (row of rows; track row; let n = $index)')
  expect(code).toContain('rows = [...rows, row]')
  expect(code).toContain('{{ n }}: {{ row }}')
  expect(compile(code, { file: 'list.tscl', target: 'client' }).warnings).toEqual([])
  expect(notes).toEqual(['list.tscl: renamed __cl_row → row, __cl_n → n (names starting with __cl_ are the compiler\'s)'])
  // a name already used in the file gets a suffix instead
  expect(migrate(source.replace('let rows', 'let row = state(0)\n  let rows'), 'list.tscl').code).toContain('@for (row_ of rows; track row_')
})

test('review: the __cl_ loop rename keeps property keys and string keys, and always yields a valid loop name', () => {
  const island = (loop: string, body: string) => `<script>\n  let rows = state([{ __cl_row: 'A' }])\n</script>\n<ul>\n  @for (${loop}) {\n    <li (click)="rows = [...rows]">${body}</li>\n  }\n</ul>\n`
  // the binding and its uses are renamed; a property read with a dot or a quoted key is the data's name and stays
  const keys = migrate(island('__cl_row of rows; track __cl_row', "{{ __cl_row['__cl_row'] }} {{ __cl_row.__cl_row }} {{ String({ ...__cl_row }) }}"), 'k.tscl').code
  expect(keys).toContain('@for (row of rows; track row)')
  expect(keys).toContain("{{ row['__cl_row'] }} {{ row.__cl_row }} {{ String({ ...row }) }}") // a spread is renamed
  expect(keys).toContain("state([{ __cl_row: 'A' }])") // an object key (name, then the colon) stays too
  // a $ in the new name is inserted literally ($$ is not a replacement pattern)
  expect(migrate(island('__cl_$$ of rows; track __cl_$$; let $ = $index', '{{ __cl_$$ }}'), 'd.tscl').code).toContain('@for ($$ of rows; track $$; let $ = $index)')
  // a name that wouldn't be an identifier, or would be an implicit $ name, becomes item
  expect(migrate(island('__cl_1 of rows; track __cl_1', '{{ __cl_1 }}'), 'n.tscl').code).toContain('@for (item of rows; track item)')
  expect(migrate(island('__cl_$index of rows; track __cl_$index', '{{ __cl_$index }}'), 'i.tscl').code).toContain('@for (item of rows; track item)')
})

test('#1918 review: @input name?: Type migrates as optional, in TypeScript and in a JavaScript script', () => {
  expect(migrate('@input count?: number\n<p>{{ count }}</p>\n', 'c.tscl').code).toContain('count?: number')
  const js = migrate('@input count?: number\n<script>\n  let n = state(0)\n</script>\n<p>{{ count }}{{ n }}</p>\n', 'c.tscl').code
  expect(js).toContain('@property {number} [count]')
})

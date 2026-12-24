// Hovers, as an editor gets them: each .tscl file goes through the content mapper (transform()), a template position is
// mapped into the TypeScript text by the span map, and TypeScript's language service answers there. One test per kind
// of position, so a hover that shows nothing, or `any`, is a failing test with its place in its name.
import ts from 'typescript6' // TypeScript 7 has no JavaScript language-service API yet; hovers are the same
import { expect, test, vi } from 'vitest'
import { transform } from '../../src/cli/mapper.ts'

// Each test builds a TypeScript language service (~0.5 s alone; more when every package's tests run at once).
vi.setConfig({ testTimeout: 30_000 })

type Files = Record<string, string>

/** The hover at the `n`th `needle` in `file` (offset `at` into the needle), as TypeScript shows it: type line and docs. */
function hover(files: Files, file: string, needle: string, { n = 0, at = 0 } = {}) {
  const virtual = new Map<string, { text: string; mappings: number[][] }>()
  for (const [name, content] of Object.entries(files)) {
    if (name.endsWith('.ts')) { virtual.set(name, { text: content, mappings: [] }); continue } // a plain module
    const out = transform({ fileName: name, content })
    virtual.set(`${name}.ts`, { text: out.text, mappings: out.mappings })
  }
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => [...virtual.keys()],
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => {
      const text = virtual.get(f)?.text ?? ts.sys.readFile(f)
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text)
    },
    getCurrentDirectory: () => '/app',
    getCompilationSettings: () => ({ strict: true, target: ts.ScriptTarget.ES2023, lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'], types: [], module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, noEmit: true }),
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: (f) => virtual.has(f) || ts.sys.fileExists(f),
    readFile: (f) => virtual.get(f)?.text ?? ts.sys.readFile(f),
    // ./card.tscl is the card's transformed text, as the content mapper serves it
    resolveModuleNameLiterals: (literals, containing) => literals.map((l) => {
      const path = new URL(l.text, `file://${containing}`).pathname
      const target = [path, `${path}.ts`].find((f) => virtual.has(f))
      return { resolvedModule: target ? { resolvedFileName: target, extension: ts.Extension.Ts } : undefined }
    }),
  }
  const service = ts.createLanguageService(host)
  if (needle === '') return { mapped: true, type: '', docs: '', errors: service.getSemanticDiagnostics(`${file}.ts`).map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' ')) }
  const source = files[file]!
  let offset = -1
  for (let i = 0; i <= n; i++) offset = source.indexOf(needle, offset + 1)
  if (offset < 0) throw new Error(`no ${needle} in ${file}`)
  offset += at
  const { mappings } = virtual.get(`${file}.ts`)!
  const span = mappings.find(([, vl, o, ol, kind]) => kind === 0 && offset >= o! && offset < o! + ol! && vl === ol)
  if (!span) return { mapped: false, type: '', docs: '' }
  const info = service.getQuickInfoAtPosition(`${file}.ts`, span[0]! + (offset - span[2]!))
  return { mapped: true, type: ts.displayPartsToString(info?.displayParts), docs: ts.displayPartsToString(info?.documentation) }
}

const card = `/** The person's name, as shown on the card. */
@input name: string
/** Age in years. */
@input age: number = 0
<p>{{ name }} ({{ age }})</p>
`
const list = `@import card from './card.tscl'
/** The people to list. */
@input people: { name: string; age: number }[]
@input user: { name: string } | null = null
<script>
  /** How many are shown. */
  let shown = state(3)
  /** @type {{ id: number; label: string }[]} */
  let picked = state([])
  /**
   * Shows three more.
   * @param {MouseEvent} event the click
   */
  function more(event) { shown += event.detail }
  /** @returns {string} */
  const label = () => 'People'
</script>
<h2>{{ label() }} {{ shown }}</h2>
@for (p of people.slice(0, shown); track p.name) {
  <card [name]="p.name" [age]="p.age" /> {{ $index }}
}
@if (user) { <b>{{ user.name }}</b> }
<button (click)="more($event)">More</button>
<i>{{ picked.length }}</i>
`
const files = { '/app/card.tscl': card, '/app/list.tscl': list }
const at = (needle: string, o: { n?: number; at?: number } = {}) => hover(files, '/app/list.tscl', needle, o)

test('a script variable, used in the template: its type and its JSDoc', () => {
  const h = at('{{ shown }}', { at: 3 })
  expect(h.type).toMatch(/shown: number/)
  expect(h.docs).toBe('How many are shown.')
})

test('an @input, used in the template: its type and its JSDoc', () => {
  const h = at('people.slice')
  expect(h.type).toMatch(/people: readonly \{\s*readonly name: string;\s*readonly age: number;\s*\}\[\]/) // inputs are read-only
  expect(h.docs).toBe('The people to list.')
})

test('an @for row and its implicit names', () => {
  expect(at('p.name', { n: 1 }).type).toMatch(/p: \{\s*readonly name: string;\s*readonly age: number;\s*\}/)
  expect(at('$index').type).toMatch(/\$index: number/)
})

test('@if narrows: inside it the value is not null', () => {
  expect(at('user.name').type).toMatch(/user: \{\s*readonly name: string;\s*\}$/) // no | null
})

test('an event handler\'s $event is the event the element fires, not a helper\'s name', () => {
  const t = at('$event').type
  expect(t).toMatch(/\$event: (Pointer|Mouse)Event & \{/) // click is a PointerEvent in current DOM types
  expect(t).toMatch(/currentTarget: HTML\w*Element/)
  expect(t).not.toContain('__cl_')
})

test('a script function\'s JSDoc @param types its parameter (a script is JavaScript: JSDoc is how it writes types)', () => {
  expect(at('event)', { n: 0 }).type).toMatch(/event: MouseEvent/)
  expect(at('more($event)').type).toMatch(/more\(event: MouseEvent\): void/)
  expect(at('more($event)').docs).toBe('Shows three more.')
})

test('JSDoc @type and @returns in a script type what they annotate', () => {
  expect(at('picked.length').type).toMatch(/picked: \{\s*id: number;\s*label: string;\s*\}\[\]/)
  expect(at('label()').type).toMatch(/label: \(\) => string/)
})

test('a component\'s prop, in the parent: the child\'s @input type and its JSDoc', () => {
  const h = at('[name]', { at: 1 })
  expect(h.type).toMatch(/name: string/)
  expect(h.docs).toBe('The person\'s name, as shown on the card.')
  expect(at('[age]', { at: 1 }).docs).toBe('Age in years.')
})

test('an @input inside its own component: type and JSDoc', () => {
  const h = hover(files, '/app/card.tscl', '{{ name }}', { at: 3 })
  expect(h.type).toMatch(/name: string/)
  expect(h.docs).toBe('The person\'s name, as shown on the card.')
})

test('@typedef with @property, @import, a destructured and a rest parameter', () => {
  const src = `<script>
  /**
   * @typedef {Object} Item
   * @property {number} id
   * @property {string} [label]
   */
  /** @import { Signal } from './signal.ts' */
  /** @type {Item[]} */
  let items = state([])
  /**
   * @param {{ id: number }} first
   * @param {...string} rest
   */
  function add({ id }, ...rest) { return id + rest.length }
  /** @param {Signal<number>} s */
  function read(s) { return s }
</script>
<p>{{ items.length }} {{ add({ id: 1 }, 'a') }} {{ read }}</p>
`
  const h = (needle: string, o = {}) => hover({ '/app/t.tscl': src, '/app/signal.ts': 'export type Signal<T> = { value: T }' }, '/app/t.tscl', needle, o)
  expect(h('items.length').type).toMatch(/items: Item\[\]/)
  expect(h('id }, ...rest').type).toMatch(/id: number/)
  expect(h('rest) {').type).toMatch(/rest: string\[\]/)
  expect(h('s) { return').type).toMatch(/s: Signal<number>/)
})

test('<script lang="ts">: annotations, an @input typed by an interface from the script, a type import', () => {
  const src = `@input user: User
<script lang="ts">
  import type { Item } from './types.ts'
  interface User {
    /** Shown in the header. */
    name: string
  }
  let items: Item[] = state([])
  const first = (list: Item[]): Item | undefined => list[0]
</script>
<p>{{ user.name }} {{ first(items)?.id }}</p>
`
  const files = { '/app/t.tscl': src, '/app/types.ts': 'export type Item = { id: number }' }
  const h = (needle: string, o = {}) => hover(files, '/app/t.tscl', needle, o)
  expect(h('user.name').type).toMatch(/user: \{\s*readonly name: string;\s*\}|user: __cl_Readonly<User>|user: User/)
  const name = h('name }}', { at: 0 })
  expect(name.type).toMatch(/name: string/)
  expect(name.docs).toBe('Shown in the header.')
  expect(h('items: Item').type).toMatch(/items: Item\[\]/)
  expect(h('first(items)').type).toMatch(/first: \(list: Item\[\]\) => Item \| undefined/)
})

test('props()/model()/events(): props.name with its doc, a defaulted prop always there, and the parent sees the docs', () => {
  const child = `<script lang="ts">
  interface Props {
    /** The person's name. */
    name: string
    /** Age in years. */
    age?: number
  }
  const props = defProps<Props>(() => ({ age: 0 }))
  /** Whether the details show. */
  let open = defModel<boolean>(() => false)
  const emit = defEvents<{ pick: string }>()
</script>
<p>{{ props.name }} {{ props.age.toFixed(0) }} {{ open }}</p>
`
  const parent = `@import card from './card.tscl'\n<card [name]="'Ada'" [age]="3" />\n`
  const files = { '/app/card.tscl': child, '/app/page.tscl': parent }
  const h = (file: string, needle: string, o = {}) => hover(files, file, needle, o)
  const name = h('/app/card.tscl', 'name }}')
  expect(name.type).toMatch(/name: string/)
  expect(name.docs).toBe("The person's name.")
  expect(h('/app/card.tscl', 'age.toFixed').type).toMatch(/age: number$/) // the default makes it always there
  expect(h('/app/card.tscl', 'open }}').docs).toBe('Whether the details show.')
  expect(h('/app/page.tscl', '[name]', { at: 1 }).docs).toBe("The person's name.")
  expect(h('/app/page.tscl', '[age]', { at: 1 }).docs).toBe('Age in years.')
})

test('context(): typed by its key; providing the wrong shape is an error, and an island reading a key that isn\'t public too', () => {
  const keys = "import { contextKey } from './runtime.ts'\nexport const themeKey = contextKey<'light' | 'dark'>('theme', { public: true })\nexport const secretKey = contextKey<string>('secret')\n"
  const runtime = 'export type ContextKey<T> = { readonly name: string; readonly public?: true; readonly __clContext?: T }\nexport function contextKey<T>(name: string, options: { public: true }): ContextKey<T> & { readonly public: true }\nexport function contextKey<T>(name: string, options?: { public?: false }): ContextKey<T>\nexport function contextKey<T>(name: string, options?: { public?: boolean }): ContextKey<T> { return options?.public ? { name, public: true } : { name } }\n'
  const reader = `<script lang="ts">
  import { themeKey } from './keys.ts'
  const theme = defContext(themeKey, () => 'light')
  let n = state(0)
</script>
<p>{{ theme }} {{ n }}</p>
`
  const provider = `<script lang="ts">\n  import { themeKey } from './keys.ts'\n  provide(themeKey, 'blue')\n  let n = state(0)\n</script>\n<slot />\n`
  const secret = `<script lang="ts">\n  import { secretKey } from './keys.ts'\n  const s = defContext(secretKey, () => '')\n  let n = state(0)\n</script>\n<p>{{ s }} {{ n }}</p>\n`
  const files = { '/app/reader.tscl': reader, '/app/provider.tscl': provider, '/app/secret.tscl': secret, '/app/keys.ts': keys, '/app/runtime.ts': runtime }
  // option 1: an island reading through a key that isn't public is a type error at the key
  expect((hover(files, '/app/secret.tscl', '') as { errors: string[] }).errors.join('\n')).toMatch(/public/)
  expect(hover(files, '/app/reader.tscl', 'theme }}').type).toMatch(/theme: "light" \| "dark"/)
  expect((hover(files, '/app/reader.tscl', '') as { errors: string[] }).errors).toEqual([])
  expect((hover(files, '/app/provider.tscl', '') as { errors: string[] }).errors.join('\n')).toMatch(/"blue"/)
})

test('review (#670): a documented @context shows its doc on hover', () => {
  const src = '/** Shared selection. */\n@context selection: string = \'\'\n<p>{{ selection }}</p>\n'
  expect(hover({ '/app/c.tscl': src }, '/app/c.tscl', 'selection }}').docs).toBe('Shared selection.')
})

test('review (#670): a script type that uses a script value (typeof item) stays where the value is, so it resolves', () => {
  const server = `<script server lang="ts">
  const item = { id: 1 }
  type Row = typeof item
  type Rows = Row[]
  const rows: Rows = [item]
</script>
<p>{{ rows[0].id }}</p>
`
  const island = `<script lang="ts">
  import type { Item } from './types.ts'
  let count = state(1)
  type Count = typeof count
  interface Box { item: Item; count: Count }
  const box: Box = { item: { id: 1 }, count }
</script>
<p>{{ box.count }}</p>
`
  const files = { '/app/s.tscl': server, '/app/i.tscl': island, '/app/types.ts': 'export type Item = { id: number }' }
  expect((hover(files, '/app/s.tscl', '') as { errors: string[] }).errors).toEqual([])
  expect((hover(files, '/app/i.tscl', '') as { errors: string[] }).errors).toEqual([])
  expect(hover(files, '/app/s.tscl', 'rows[0]').type).toMatch(/rows: Rows/)
})

test('review (#670): factory defaults reach the checker as written (TypeScript), for props(), model() and context()', () => {
  const src = `<script lang="ts">
  import { nameKey } from './keys.ts'
  type Size = 'sm' | 'lg'
  const props = defProps<{ size?: Size }>(() => ({ size: 'sm' as Size }))
  let open = defModel<boolean>(() => (0 as unknown) as boolean)
  const label = defContext(nameKey, () => 1 as unknown as string)
</script>
<p>{{ props.size }} {{ open }} {{ label }}</p>
`
  const files = { '/app/a.tscl': src, '/app/keys.ts': 'export const nameKey: { readonly name: string; readonly public: true; readonly __clContext?: string } = { name: "n", public: true }\n' }
  expect((hover(files, '/app/a.tscl', '') as { errors: string[] }).errors).toEqual([])
})

test('review (#670): an exported type that stays with its script value (export type Row = typeof item) checks cleanly', () => {
  const src = '<script lang="ts">\n  const item = { id: 1 }\n  export type Row = typeof item\n  export interface Box { row: Row }\n  let n = state<Box | null>(null)\n</script>\n<p>{{ n }}</p>\n'
  expect((hover({ '/app/a.tscl': src }, '/app/a.tscl', '') as { errors: string[] }).errors).toEqual([])
})

test('const { label, size = \'sm\' } = defProps<T>(): the names hover with their type and doc, in the template and in a parent', () => {
  const child = "<script lang=\"ts\">\n  interface Props {\n    /** What it says. */\n    label: string\n    size?: 'sm' | 'lg'\n  }\n  const { label, size = 'sm' } = defProps<Props>()\n</script>\n<span [data-size]=\"size\">{{ label }}</span>\n"
  const parent = "@import tagLabel from './tag.tscl'\n<tagLabel label=\"x\" />\n"
  const files = { '/app/tag.tscl': child, '/app/page.tscl': parent }
  const h = hover(files, '/app/tag.tscl', 'label }}')
  expect(h.type).toMatch(/label: string/)
  expect(h.docs).toBe('What it says.')
  expect(hover(files, '/app/tag.tscl', '="size"', { at: 2 }).type).toMatch(/size: "sm" \| "lg"/)
  expect((hover(files, '/app/tag.tscl', '') as { errors: string[] }).errors).toEqual([])
})

test('#1048: hovers inside x!, x as T and x satisfies T: the value, the type, and what is after the !', () => {
  const files = { '/app/t.tscl': `<script lang="ts">
  interface Item { name: string }
  let picked = state<Item | null>(null)
</script>
<p (click)="picked = ($event as unknown as Item)">{{ picked!.name }} {{ (picked as Item).name }} {{ picked satisfies Item | null }}</p>
` }
  const h = (needle: string, o: { n?: number; at?: number } = {}) => hover(files, '/app/t.tscl', needle, o).type
  expect(h('picked!', { n: 0 })).toMatch(/picked: Item \| null/)
  expect(h('picked!.name', { at: 8 })).toBe('(property) Item.name: string')
  expect(h('Item).name', { n: 0 })).toBe('interface Item')
  expect(h('(picked as', { at: 1 })).toMatch(/picked: Item \| null/)
  expect(h('Item | null }}')).toBe('interface Item')
  expect(h('Item)">')).toBe('interface Item')
  expect(hover(files, '/app/t.tscl', '').errors).toEqual([])
})

test('state, derived, shared and effect in a script show their docs on hover, not only their types', () => {
  const files = {
    '/app/todos.ts': "import { state } from 'clarusjs/runtime'\nexport const todos = state<string[]>([])\n",
    '/app/c.tscl': `<script>
  import { todos } from './todos.ts'
  let count = state(0)
  const double = derived(() => count * 2)
  let items = shared(todos)
  effect(() => { document.title = String(count) })
</script>
<p>{{ double }} {{ items.length }}</p>
`,
  }
  for (const [name, words] of [['state(', 'reactive value'], ['derived(', 'computed from'], ['shared(', 'store'], ['effect(', 'again when']] as const) {
    const h = hover(files, '/app/c.tscl', name)
    expect(h.mapped, name).toBe(true)
    expect(h.docs, name).toContain(words)
  }
})

test('defProps, defModel, defEvents and defContext in a script show their docs on hover', () => {
  const files = {
    '/app/keys.ts': "import { contextKey } from 'clarusjs/runtime'\nexport const themeKey = contextKey<string>('theme')\n",
    '/app/c.tscl': `<script lang="ts">
  import { themeKey } from './keys.ts'
  const { size = 'md' } = defProps<{ size?: 'sm' | 'md' }>()
  let value = defModel<string>()
  const emit = defEvents<{ pick: string }>()
  const theme = defContext(themeKey)
</script>
<p (click)="emit('pick', size)">{{ value }} {{ theme }}</p>
`,
  }
  for (const [name, words] of [['defProps', 'inputs'], ['defModel', 'two-way'], ['defEvents', 'events'], ['defContext', 'context']] as const) {
    const h = hover(files, '/app/c.tscl', name)
    expect(h.mapped, name).toBe(true)
    expect(h.docs, name).toContain(words)
  }
  expect(hover(files, '/app/c.tscl', '').errors).toEqual([])
})

// #1078 review: the hover's declaration was global, so a factory used as a value elsewhere in the script (compiled
// away nowhere, a ReferenceError when it runs) type-checked. It is declared only at the factory's own statement.
test('#1078 review: a factory read as a value is still an unknown name; the factory itself still hovers', () => {
  const files = {
    '/app/c.tscl': `<script lang="ts">
  const { size } = defProps<{ size?: string }>()
  const factory = defProps
  factory()
</script>
<p>{{ size }}</p>
`,
  }
  expect(hover(files, '/app/c.tscl', 'defProps').docs).toContain('inputs')
  expect((hover(files, '/app/c.tscl', '') as { errors: string[] }).errors.join('\n')).toContain("Cannot find name 'defProps'")
})

test('#1078 review: the factories hover in a JavaScript script, and a comment or a string naming one changes nothing', () => {
  const js = { '/app/c.tscl': `<script>\n  /** @type {{ size?: string }} */\n  const { size } = defProps()\n</script>\n<p>{{ size }}</p>\n` }
  expect(hover(js, '/app/c.tscl', 'defProps').docs).toContain('inputs')
  const files = {
    '/app/c.tscl': `<script lang="ts">
  // const defProps is the inputs factory
  const { name = 'defModel(' } = defProps<{ name?: string }>()
  let value = defModel<string>()
</script>
<p>{{ name }} {{ value }}</p>
`,
  }
  expect(hover(files, '/app/c.tscl', 'defProps', { n: 1 }).docs).toContain('inputs')
  const model = hover(files, '/app/c.tscl', 'defModel', { n: 1 })
  expect(model.mapped).toBe(true)
  expect(model.docs).toContain('two-way')
  expect(hover(files, '/app/c.tscl', '').errors).toEqual([])
})

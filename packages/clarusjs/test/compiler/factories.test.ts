// props()/model()/events() in <script lang="ts">: a component's API declared in its script. They become the declarations
// @input, @model and @event make, so they render, attach and type-check the same way.
import { expect, test } from 'vitest'
import { compile, parse } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const card = `<script lang="ts">
  interface Props {
    /** The person's name. */
    name: string
    /** Age in years. */
    age?: number
    tags?: string[]
  }
  const props = props<Props>(() => ({ age: 0, tags: [] }))
  /** Whether the details show. */
  let open = model<boolean>(() => false)
  const emit = events<{ pick: string; close: void }>()
  const label = () => props.name + ' (' + props.age + ')'
</script>
<button (click)="open = !open; emit('pick', props.name)">{{ label() }} {{ props.tags.length }}</button>
`

test('they declare what @input, @model and @event declare, with types, defaults and docs', () => {
  const p = parse(card, 'card.tscl')
  expect(p.inputs.map((i) => [i.name, i.type, i.default, i.model ?? false, i.doc])).toEqual([
    ['name', 'string', undefined, false, "/** The person's name. */"],
    ['age', 'number', '0', false, '/** Age in years. */'],
    ['tags', 'string[]', '[]', false, undefined],
    ['open', 'boolean', 'false', true, '/** Whether the details show. */'],
  ])
  expect(p.events.map((e) => [e.name, e.type])).toEqual([['pick', 'string'], ['close', 'void']])
  expect(p.props).toEqual({ name: 'props', keys: ['name', 'age', 'tags'], nameStart: card.indexOf('props = props') }) // where it's declared, for hovers
  expect(p.script!.code).not.toMatch(/props<|model<|events</) // the statements are spaces
})

test('the server renders props.name, with defaults; the client reads props through getters (reactive)', async () => {
  const server = compile(card, { file: 'card.tscl', target: 'server', clientUrl: '/card.js' }).code
  const html = await (await importCode(server, 'factories-card')).render({ name: 'Ada' })
  expect(html).toContain('Ada (0)<!--]--> <!--[1-->0<!--]-->') // props.tags.length is a reactive hole too
  const client = compile(card, { file: 'card.tscl', target: 'client' }).code
  expect(client).toContain('const props = { get name() { return name.get() }, get age() { return age.get() }, get tags() { return tags.get() } }')
  expect(client).toContain('__cl_modelInput(__cl_root, "open"')
  expect(client).toContain('__cl_declare(__cl_root, ["pick","close"])')
})

test('mistakes are errors at their place', () => {
  const at = (script: string) => { try { compile(`<script lang="ts">\n${script}\n</script>\n<p></p>`, { file: 'a.tscl', target: 'client' }); return 'compiled' } catch (e) { return (e as Error).message } }
  expect(at('  const props = defProps<{ name: string }>(() => ({ name: "x" }))')).toMatch(/a\.tscl:2:\d+ defProps\(\): "name" is required, so it takes no default/)
  expect(at('  const props = defProps<{ name?: string }>(() => ({ nmae: "x" }))')).toMatch(/defProps\(\): "nmae" isn't a prop/)
  expect(at("  import type { P } from './p.ts'\n  const props = defProps<P>()")).toMatch(/a\.tscl:3:\d+ defProps<P>\(\): P is imported from '\.\/p\.ts', and the compiler reads the members from this file only/)
  expect(at('  const open = defModel<boolean>()')).toMatch(/defModel\(\): let name = defModel/)
  expect(at('  const send = defEvents<{ a: 1 }>()')).toMatch(/defEvents\(\): const emit = defEvents/)
})

test('lint: a prop read as props.name is used; one never read is reported as a prop', async () => {
  const { lint } = await import('../../src/compiler/lint.ts')
  const src = '<script lang="ts">\n  const props = props<{ name?: string; spare?: number }>(() => ({ name: "x" }))\n</script>\n<p>{{ props.name }}</p>\n'
  expect(lint(src, 'a.tscl').filter((m) => m.rule === 'unused-input').map((m) => m.message)).toEqual(['prop spare is never used'])
  const passedOn = '<script lang="ts">\n  const props = props<{ name?: string; spare?: number }>()\n  const all = () => ({ ...props })\n</script>\n<p>{{ all() }}</p>\n'
  expect(lint(passedOn, 'a.tscl').filter((m) => m.rule === 'unused-input')).toEqual([])
})

test('context(): an island reads context through a public key; the value at render travels with its props', async () => {
  const keys = 'export const themeKey = { name: "theme", public: true }\nexport const secretKey = { name: "secret" }\n'
  const reader = `<script lang="ts">
  import { themeKey } from './keys.ts'
  const theme = context(themeKey, () => 'light')
  let n = state(0)
</script>
<p>{{ theme }} {{ n }}</p>
`
  const deps = { './keys.ts': keys }
  const server = compile(reader, { file: 'reader.tscl', target: 'server', clientUrl: '/r.js' }).code
  const r = await importCode(server, 'cx-reader', deps)
  const provided = await r.render({}, undefined, { cx: { theme: 'dark', [Symbol.for('clarusjs.publicContext')]: new Set(['theme']) } }) // as provide(publicKey, …) leaves it
  expect(provided).toContain('dark')
  expect(provided).toMatch(/p="[^"]*__cl_cx[^"]*theme[^"]*dark/) // sent with its props
  expect(await r.render({})).toContain('light') // nothing provided: the fallback
  const client = compile(reader, { file: 'reader.tscl', target: 'client' }).code
  expect(client).toContain('const __cl_cx = __cl_props.__cl_cx')
  expect(client).toContain('__cl_cx[themeKey.name]')
  // a key that isn't public: rendering the island refuses to write the value into the page
  const secret = compile(reader.replace(/themeKey/g, 'secretKey'), { file: 'secret.tscl', target: 'server', clientUrl: '/s.js' }).code
  await expect((async () => (await importCode(secret, 'cx-secret', deps)).render({}, undefined, { cx: { secret: 'x' } }))()).rejects.toThrow(/<secret> is an island and reads context "secret", which isn't public/)
})

test('option 1: an island reading context by name, or context() without a key, is a build error that says how', () => {
  const at = (src: string) => { try { compile(src, { file: 'a.tscl', target: 'client' }); return 'compiled' } catch (e) { return (e as Error).message } }
  expect(at('@context tabs: string\n<script>\n  let n = state(0)\n</script>\n<p>{{ tabs }}</p>')).toMatch(/a\.tscl:1:1 context "tabs" is read in an island.*contextKey<T>\('tabs', \{ public: true \}\)/)
  expect(at('<script lang="ts">\n  const tabs = defContext<string>(() => "")\n</script>\n<p></p>')).toMatch(/a\.tscl:2:\d+ defContext\(\) reads through a typed key/)
  expect(at('@context tabs: string\n<p>{{ tabs }}</p>')).toBe('compiled') // no script: not in the page, any context
})

test('provide(key, value) with a typed key; a context() without a fallback and no provider is a clear error', async () => {
  const provider = `<script lang="ts">\n  import { themeKey } from './keys.ts'\n  provide(themeKey, 'dark')\n  let n = state(0)\n</script>\n<slot />\n`
  const code = compile(provider, { file: 'p.tscl', target: 'server', clientUrl: '/p.js' }).code
  expect(code).toMatch(/provide\(themeKey, \(\) => \('dark'\)\)/)
  expect(code).toContain("typeof k === 'string' ? k : k.name")
  const strict = compile('<script lang="ts">\n  import { tabsKey } from \'./keys.ts\'\n  const tabs = context(tabsKey)\n  let n = state(0)\n</script>\n<p>{{ tabs.value }}</p>\n', { file: 'strict.tscl', target: 'server', clientUrl: '/s.js' }).code
  await expect((async () => (await importCode(strict, 'cx-strict', { './keys.ts': 'export const tabsKey = { name: "tabs", public: true }\n' })).render({}))()).rejects.toThrow(/<strict> reads context "tabs", which no component around it provides/)
})

test('review (#670): an island sends a context only if the provider opted in too, not just its own key; public means exactly true', async () => {
  const keys = 'export const publicKey = { name: "session", public: true }\nexport const privateKey = { name: "session" }\nexport const sneakyKey = { name: "session", public: "false" }\n'
  const deps = { './keys.ts': keys }
  const reader = (key: string) => `<script lang="ts">\n  import { ${key} } from './keys.ts'\n  const session = context(${key}, () => 'none')\n  let n = state(0)\n</script>\n<p>{{ session }} {{ n }}</p>\n`
  const provider = (key: string) => `@import reader from './reader.tscl'\n<script lang="ts">\n  import { ${key} } from './keys.ts'\n  provide(${key}, 'secret')\n  let m = state(0)\n</script>\n<reader />\n`
  const readerCode = compile(reader('publicKey'), { file: 'reader.tscl', target: 'server', clientUrl: '/r.js' }).code
  const run = async (providerKey: string, name: string) => {
    const page = compile(provider(providerKey), { file: 'page.tscl', target: 'server', clientUrl: '/p.js' }).code
    return (await importCode(page, name, { ...deps, './reader.tscl': readerCode })).render({})
  }
  await expect(run('privateKey', 'cx-leak')).rejects.toThrow(/reads context "session", which isn't public/) // provider didn't opt in
  expect(await run('publicKey', 'cx-ok')).toContain('secret') // both did
  // a reader key whose public isn't exactly true
  const sneaky = compile(reader('sneakyKey'), { file: 'reader.tscl', target: 'server', clientUrl: '/r.js' }).code
  await expect((async () => (await importCode(sneaky, 'cx-sneaky', deps)).render({}, undefined, { cx: { session: 'x', [Symbol.for('clarusjs.publicContext')]: new Set(['session']) } }))()).rejects.toThrow(/isn't public/)
})

test('a script holding only props(), context() and types leaves the component static: nothing ships', async () => {
  const badge = `<script lang="ts">
  import { themeKey } from './keys.ts'
  interface Props { label: string; tone?: 'neutral' | 'danger' }
  const props = props<Props>(() => ({ tone: 'neutral' }))
  const theme = context(themeKey, () => 'light')
</script>
<span [data-tone]="props.tone" [class]="theme">{{ props.label }}</span>
`
  expect(compile(badge, { file: 'badge.tscl', target: 'client' }).code.trim()).toBe('export {}')
  const server = compile(badge, { file: 'badge.tscl', target: 'server' }).code
  const html = await (await importCode(server, 'static-badge', { './keys.ts': 'export const themeKey = { name: "theme" }\n' })).render({ label: 'New' }, undefined, { cx: { theme: 'dark' } })
  expect(html).not.toContain('<cl-island')
  expect(html).toMatch(/<span data-tone="neutral" class="dark[^"]*">New<\/span>/) // a private key is fine: nothing reaches the page but the HTML
  // model() or events() still make an island (the parent binds it, or it sends)
  expect(compile('<script lang="ts">\n  let open = model<boolean>(() => false)\n</script>\n<p>{{ open }}</p>', { file: 'm.tscl', target: 'client' }).code).toContain('export function attach')
})

// #944: the factories are named defProps(), defEvents(), defModel() and defContext(); the old names compile for one minor, with a
// located warning naming the new one.
const renamed = `<script lang="ts">
  import { themeKey } from './keys.ts'
  interface Props {
    /** The person's name. */
    name: string
    age?: number
  }
  const props = defProps<Props>(() => ({ age: 0 }))
  let open = defModel<boolean>(() => false)
  const emit = defEvents<{ pick: string }>()
  const theme = defContext(themeKey, () => 'light')
</script>
<button (click)="open = !open; emit('pick', props.name)">{{ props.name }} {{ props.age }} {{ theme }}</button>
`
const old = renamed.replace('defProps<', 'props<').replace('defModel<', 'model<').replace('defEvents<', 'events<').replace('defContext(', 'context(')

test('#944: defProps(), defModel(), defEvents() and defContext() declare what props(), model(), events() and context() did', () => {
  const p = parse(renamed, 'card.tscl'), q = parse(old, 'card.tscl')
  const api = (x: typeof p) => [x.inputs.map((i) => [i.name, i.type, i.default ?? null, i.model ?? false, i.doc ?? null]), x.events.map((e) => [e.name, e.type]), x.contexts.map((c) => [c.name, c.key]), x.props?.keys]
  expect(api(p)).toEqual(api(q))
  expect(p.inputs.map((i) => i.name)).toEqual(['name', 'age', 'open'])
  expect(p.script!.code).not.toMatch(/defProps<|defModel<|defEvents<|defContext\(/)
  expect(compile(renamed, { file: 'card.tscl', target: 'server', clientUrl: '/c.js' }).warnings).toEqual([])
  expect(compile(renamed, { file: 'card.tscl', target: 'client' }).code).toBe(compile(old, { file: 'card.tscl', target: 'client' }).code)
})

test('#944: the old names still compile, each with a located warning naming the new one', () => {
  const { warnings } = compile(old, { file: 'card.tscl', target: 'server', clientUrl: '/c.js' })
  expect(warnings.map((w) => w.message)).toEqual([
    'card.tscl:8:17 props() is now defProps(): const props = defProps<T>() (clarusjs migrate renames it). The old name is an error from the next minor',
    'card.tscl:9:14 model() is now defModel(): let value = defModel<T>() (clarusjs migrate renames it). The old name is an error from the next minor',
    'card.tscl:10:16 events() is now defEvents(): const emit = defEvents<T>() (clarusjs migrate renames it). The old name is an error from the next minor',
    'card.tscl:11:17 context() is now defContext(): const theme = defContext(key) (clarusjs migrate renames it). The old name is an error from the next minor',
  ])
  // The JavaScript form too
  const js = compile('<script>\n  /** @type {{ a: string }} */\n  const props = props()\n</script>\n<p>{{ props.a }}</p>\n', { file: 'j.tscl', target: 'server', clientUrl: '/j.js' })
  expect(js.warnings.map((w) => w.message)).toEqual([expect.stringMatching(/^j\.tscl:3:17 props\(\) is now defProps\(\)/)])
})

test('#944: the factories\' messages name the new factories', () => {
  const at = (src: string) => { try { parse(src, 'a.tscl'); return '' } catch (e) { return (e as Error).message } }
  expect(at('<script lang="ts">\n  const go = defEvents<{ a: string }>()\n</script>\n<p></p>')).toMatch(/defEvents\(\): const emit = defEvents</)
  expect(at('<script lang="ts">\n  const a = defProps<{ a: string }>()\n  const b = defProps<{ b: string }>()\n</script>\n<p></p>')).toMatch(/defProps\(\): one per component/)
})

test('a prop name that is not a JavaScript name is read as props.x, and an error only where it must be a variable (#830)', () => {
  const at = (src: string) => { try { compile(src, { file: 'a.tscl', target: 'server', clientUrl: '/a.js' }); return 'compiled' } catch (e) { return (e as Error).message } }
  // #1474: read as props['data-x']; #1473: read as props.class
  expect(at(`<script lang="ts">\n  const props = defProps<{ label: string; 'data-x': string }>()\n</script>\n<p>{{ props['data-x'] }}</p>`)).toBe('compiled')
  expect(at(`<script lang="ts">\n  const props = defProps<{ class: string }>()\n</script>\n<p>{{ props.class }}</p>`)).toBe('compiled')
  expect(at('@input class: string\n<p></p>')).toMatch(/^a\.tscl:1:8 "class" can't be a variable name/)
  // review #1471: a quoted key that parses as a pattern (a default, two names, a rename) is a key like any other
  for (const k of ['x=1', 'a,b', 'a:b']) expect(at(`<script lang="ts">\n  const props = defProps<{ '${k}': string }>()\n</script>\n<p>{{ props['${k}'] }}</p>`)).toBe('compiled')
  expect(at(`<script lang="ts">\n  const props = defProps<{ 'label': string }>()\n</script>\n<p>{{ props.label }}</p>`)).toBe('compiled') // quoted, but a name
  expect(at(`<script lang="ts">\n  const emit = defEvents<{ 'my-ev': [] }>()\n</script>\n<button (click)="emit('my-ev')"></button>`)).toBe('compiled') // events are strings
})

test('#1716: an imported props type, not destructured, is an error that says what to write instead; the ways it suggests compile', () => {
  const at = (script: string) => { try { compile(`<script lang="ts">\n${script}\n</script>\n<p>{{ props }}</p>`, { file: 'a.tscl', target: 'server' }); return 'compiled' } catch (e) { return (e as Error).message } }
  const imp = "  import type { TaskType } from '~/lib/schema/task'\n"
  expect(at(`${imp}  const props = defProps<TaskType>()`)).toBe(
    "a.tscl:3:26 defProps<TaskType>(): TaskType is imported from '~/lib/schema/task', and the compiler reads the members from this file only: write them here with the imported types (defProps<{ name: TaskType['name'] }>()), take it as one prop (defProps<{ task: TaskType }>()), or destructure it (const { name } = defProps<TaskType>()), and the pattern names the props",
  )
  expect(at(`${imp}  const props = defProps<{ name: TaskType['name']; task?: TaskType }>()`)).toBe('compiled')
  expect(at("  import type { Picks } from './events.ts'\n  const emit = defEvents<Picks>()")).toBe("a.tscl:3:26 defEvents<Picks>(): Picks is imported from './events.ts', and the compiler reads the members from this file only: write them here with the imported types (defEvents<{ name: Picks['name'] }>())")
})

test('#1716: destructured, an imported props type names its props by the pattern, each typed by the import', () => {
  const p = parse(`<script lang="ts">\n  import type { TaskType } from '~/lib/schema/task'\n  const { title, done = false } = defProps<TaskType>()\n</script>\n<p>{{ title }} {{ done }}</p>\n`, 'a.tscl')
  expect(p.inputs.map((i) => [i.name, i.type, i.default, i.optional ?? false])).toEqual([
    ['title', "TaskType['title']", undefined, false],
    ['done', "TaskType['done']", 'false', false],
  ])
  const at = (script: string) => { try { compile(`<script lang="ts">\n${script}\n</script>\n<p>{{ props }}</p>`, { file: 'a.tscl', target: 'server' }); return 'compiled' } catch (e) { return (e as Error).message } }
  // Not destructured: the error says so too
  expect(at("  import type { TaskType } from '~/lib/schema/task'\n  const props = defProps<TaskType>()")).toContain('or destructure it (const { name } = defProps<TaskType>()), and the pattern names the props')
})

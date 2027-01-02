// #304: template lint rules only clarusjs understands, located like compile errors.
import { expect, test } from 'vitest'
import { applyFixes, lint, lintRules, type LintRule, type LintRuleDef } from '../../src/compiler/index.ts'

const file = 'src/pages/x.tscl' // a page: several top-level elements are fine (one-root: test/compiler/one-root.test.ts)
// One-word names (card) in these sources: multi-word-name is off here but in its own test.
const rules = (source: string, config?: Parameters<typeof lint>[2]) => lint(source, file, { 'multi-word-name': 'off', ...config }).map((m) => `${m.line}:${m.column} ${m.severity} ${m.rule}`)

test('a clean component has nothing to say', () => {
  const source = `@import siteBadge from './badge.tscl'
@import { site } from '../site.ts'
@input title: string
@input count: number = 0
<script>
  let n = state(count)
</script>
<h1>{{ title }} {{ site.name }}</h1>
<siteBadge [n]="n" />
<img src="/a.png" alt="A" />
<img src="/b.png" alt="" />
<label>Name <input /></label>
<label for="e">Email</label><input id="e" />
<button (click)="n++">Add</button>
<button aria-label="Close">×</button>
<a href="/x"><img src="/i.png" alt="Home" /></a>
<a href="/y">{{ title }}</a>
`
  expect(lint(source, file)).toEqual([])
})

test('unused-input: an @input (or @model) the template and script never read', () => {
  expect(rules('@input title: string\n@input used: string\n@model open: boolean = false\n<p>{{ used }}</p>\n')).toEqual([
    '1:1 warning unused-input',
    '3:1 warning unused-input',
  ])
  // Read in the script, in an attribute, in an @if, an @for, an interpolated attribute, or another input's default.
  expect(rules('@input a: number\n@input b: string\n@input c: boolean\n@input d: string[]\n@input e: string\n@input f: number = a\n<script>\n  const x = derived(() => f)\n</script>\n<p [title]="b" class="k-{{ e }}">@if (c) {<i>{{ x }}</i>}</p>\n@for (i of d; track i) {<b>{{ i }}</b>}\n')).toEqual([])
  // A name inside a longer one, or a property of something else, isn't a read.
  expect(rules('@input name: string\n<p>{{ user.name }} {{ names }}</p>\n')).toEqual(['1:1 warning unused-input'])
})

test('unused-import: a component never used as a tag, and data never read', () => {
  expect(rules("@import card from './card.tscl'\n@import { a, b as c } from './data.ts'\n<p>{{ a }}</p>\n")).toEqual([
    '1:1 warning unused-import',
    '2:1 warning unused-import',
  ])
  expect(lint("@import { a, b as c } from './data.ts'\n<p>{{ a }}</p>\n", file)[0]!.message).toBe("'c' is imported but never used")
  // Used in a slot fill, in a branch, or as a type.
  expect(rules("@import card from './card.tscl'\n@import { Kind } from './kinds.ts'\n@input k: Kind\n@if (k) {<card />}\n")).toEqual([])
})

test('img-alt: every <img> has an alt, empty for decoration', () => {
  expect(rules('<img src="/a.png" />\n<img [alt]="x" src="/b.png" />\n')).toEqual(['1:1 warning img-alt'])
})

test('label-field: a <label> names a field, by for="…" or by holding one', () => {
  expect(rules('<label>Name</label>\n<label>Pick <select></select></label>\n<label [for]="id">Id</label>\n')).toEqual(['1:1 warning label-field'])
  // A component or a slot may render the field: given the benefit of the doubt.
  expect(rules("@import field from './field.tscl'\n<label>Name <field /></label>\n<label><slot /></label>\n")).toEqual([])
})

test('accessible-name: a button or link with no text, label or title', () => {
  expect(rules('<button></button>\n<a href="/x"><svg></svg></a>\n<a href="/y"><img src="/i.png" alt="" /></a>\n<a name="top"></a>\n')).toEqual([
    '1:1 warning accessible-name',
    '2:1 warning accessible-name',
    '3:1 warning accessible-name',
  ])
  expect(rules('<button title="Close"><svg></svg></button>\n<button><slot /></button>\n<a [href]="u" aria-labelledby="t"></a>\n')).toEqual([])
})

test('rules nested in @if, @for and slot fills are found too', () => {
  expect(rules('@if (true) {\n  @for (i of [1]; track i) {\n    <img src="/a.png" />\n  }\n}\n')).toEqual(['3:5 warning img-alt'])
})

test('a {{-- clarusjs-ignore --}} comment skips the next line: all rules, or the ones it names', () => {
  expect(rules('{{-- clarusjs-ignore img-alt --}}\n<img src="/a.png" />\n<img src="/b.png" />\n')).toEqual(['3:1 warning img-alt'])
  expect(rules('{{-- clarusjs-ignore --}}\n<button><img src="/a.png" /></button>\n')).toEqual([])
  expect(rules('{{-- clarusjs-ignore label-field --}}\n<img src="/a.png" />\n')).toEqual(['2:1 warning img-alt'])
  expect(rules('<img src="/a.png" /> {{-- clarusjs-ignore img-alt --}}\n')).toEqual([]) // or the same line
})

test('rules can be turned off, or raised to errors', () => {
  expect(rules('<img src="/a.png" />\n<button></button>\n', { 'img-alt': 'off', 'accessible-name': 'error' })).toEqual(['2:1 error accessible-name'])
})

test('messages say what to do, and locations are 1-based', () => {
  const [m] = lint('<p>\n  <img src="/a.png" />\n</p>\n', file)
  expect(m).toMatchObject({ rule: 'img-alt', severity: 'warning', file, line: 2, column: 3 })
  expect(m!.message).toBe('<img> without alt: describe the image, or use alt="" when it is decoration')
})

test("a project's own rules run beside the built-in ones, with the same levels and ignores", () => {
  // The recipe from the Lint guide: no inline style="…", so styles stay in <style> blocks.
  const noInlineStyle: LintRuleDef = {
    name: 'no-inline-style',
    check({ elements, report }) {
      for (const el of elements) {
        const style = el.attrs.find((a) => a.name === 'style')
        if (style) report(style.start, `inline style on <${el.tag}>: move it to a <style> block`)
      }
    },
  }
  const source = '<p style="color: red">a</p>\n{{-- clarusjs-ignore no-inline-style --}}\n<b style="x">b</b>\n<img src="/a.png" />\n'
  expect(lint(source, file, {}, [noInlineStyle]).map((m) => `${m.line}:${m.column} ${m.severity} ${m.rule} ${m.message}`)).toEqual([
    '1:4 warning no-inline-style inline style on <p>: move it to a <style> block',
    '4:1 warning img-alt <img> without alt: describe the image, or use alt="" when it is decoration',
  ])
  expect(lint(source, file, { 'no-inline-style': 'error', 'img-alt': 'off' }, [noInlineStyle]).map((m) => m.severity)).toEqual(['error'])
})

test('a rule that throws is reported as its own finding, not a crash', () => {
  const broken: LintRuleDef = { name: 'broken', check() { throw new Error('oops') } }
  expect(lint('<p></p>\n', file, {}, [broken])).toEqual([expect.objectContaining({ rule: 'broken', severity: 'error', line: 1, column: 1, message: 'the rule failed: oops' })])
})

test('applyFixes: several edits, from the end, skipping any that overlap; messages without one are ignored', async () => {
  const { applyFixes } = await import('../../src/compiler/index.ts')
  const at = (start: number, end: number, text: string) => ({ rule: 'r', severity: 'warning' as const, message: '', file: 'f', line: 1, column: 1, start, fix: { start, end, text } })
  expect(applyFixes('abcdef', [at(0, 1, 'X'), at(4, 6, 'YZ!'), { ...at(2, 3, 'Q'), fix: undefined }])).toBe('XbcdYZ!')
  expect(applyFixes('abcdef', [at(0, 3, 'X'), at(2, 4, 'Y')])).toBe('Xdef')
})

test('for-shadow: an @for item named like a script name, an input, a model or an import', () => {
  const source = `@import badge from './badge.tscl'
@import { site } from '../site.ts'
@input title: string
@model open: boolean = false
<script>
  const item = 'not-last:after:ml-1'
  let rows = state([{ label: 'a' }])
  function pick() {}
</script>
<script server>
  const crumb = 'x'
</script>
<ul>
  @for (item of rows; track $index) { <li [class]="item">{{ item.label }} {{ title }} {{ site.name }} {{ crumb }} <badge /></li> }
  @for (pick of rows; track $index) { <li>{{ pick.label }}</li> }
  @for (title of rows; track $index) { <li>{{ title.label }}</li> }
  @for (open of rows; track $index) { <li>{{ open.label }}</li> }
  @for (badge of rows; track $index) { <li>{{ badge.label }}</li> }
  @for (site of rows; track $index) { <li>{{ site.label }}</li> }
  @for (crumb of rows; track $index) { <li>{{ crumb.label }}</li> }
  @for (row of rows; track $index) { <li>{{ row.label }}</li> }
</ul>
<button (click)="pick()">p</button>
`
  const found = lint(source, file).filter((m) => m.rule === 'for-shadow')
  expect(found.map((m) => `${m.line}:${m.column}`)).toEqual(['14:9', '15:9', '16:9', '17:9', '18:9', '19:9', '20:9'])
  expect(found[0]!.message).toBe("the row's item hides the script's item inside this @for: rename one of them")
  expect(found.map((m) => m.message.split(' hides ')[1]!.split(' inside')[0])).toEqual([
    "the script's item", "the script's pick", '@input title', '@model open', 'the import badge', 'the import site', "the server script's crumb",
  ])
})

test('for-shadow: a script it can\'t parse is left alone (the compiler reports it)', () => {
  expect(lint('<script>\n  let a = (\n</script>\n@for (a of [1]; track a) { <i>{{ a }}</i> }\n', file).filter((m) => m.rule === 'for-shadow')).toEqual([])
})

test('multi-word-name: a component imported under one word warns (it has no kebab-case tag); two words or more are fine', () => {
  const on = { 'multi-word-name': 'warn' } as const
  expect(rules("@import card from './card.tscl'\n@import UserCard from './card.tscl'\n@import uiCard from './card.tscl'\n<card /><UserCard /><ui-card />\n", on)).toEqual(['1:1 warning multi-word-name'])
  expect(lint("@import card from './card.tscl'\n<card />\n", file)[0]!.message).toBe("'card' is one word: give components two or more (e.g. appCard), so the tag has a kebab-case form and can't be mistaken for an HTML element")
  expect(rules("@import XMLViewer from './x.tscl'\n<XMLViewer />\n", on)).toEqual([]) // xml-viewer
})

test("@transition's arguments read names: an @input used only there is used", () => {
  const source = "@input speed: number = 200\n<script>\n  let open = state(true)\n</script>\n<div>\n  <button type=\"button\" (click)=\"open = !open\">Toggle</button>\n  @transition ('fade', { duration: speed }) { @if (open) { <p>A</p> } }\n</div>\n"
  expect(lint(source, file).filter((m) => m.rule === 'unused-input')).toEqual([])
})

test('#602 server-env-in-browser: an error by default, for process.env and unprefixed import.meta.env in browser scripts', () => {
  const source = `<script server>
  const key = process.env.API_KEY
</script>
<script>
  const a = process.env.API_KEY
  const mode = process.env.NODE_ENV
  const b = import.meta.env.SECRET
  const c = import.meta.env.VITE_PUBLIC_URL + import.meta.env.DEV + import.meta.env.BASE_URL
  let n = state(0)
</script>
<button (click)="n++">{{ n }} {{ key }}</button>
`
  const found = lint(source, file).filter((m) => m.rule === 'server-env-in-browser')
  expect(found.map((m) => `${m.line}:${m.column} ${m.severity}`)).toEqual(['5:13 error', '7:13 error'])
  expect(found[0]!.message).toBe("process.env runs in the browser here, where it doesn't exist: read API_KEY in <script server> or a load(), or name it VITE_API_KEY to send it to the browser")
  expect(found[1]!.message).toBe("import.meta.env.SECRET is never sent to the browser (only VITE_ variables are): read it in <script server> or a load(), or name it VITE_SECRET")
  expect(rules(source, { 'server-env-in-browser': 'warn' }).filter((r) => r.endsWith('server-env-in-browser'))).toEqual(['5:13 warning server-env-in-browser', '7:13 warning server-env-in-browser'])
  expect(rules('<script inline>console.log(process.env.TOKEN)</script>')).toEqual(['1:28 error server-env-in-browser'])
})

test('#1948 server-env-in-browser: every way of reading process.env, not just process.env written out', () => {
  const at = (line: string) => lint(`<script>\n  ${line}\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n`, file).filter((m) => m.rule === 'server-env-in-browser').map((m) => m.message.replace(/ in <script server>.*/, ''))
  for (const read of ['globalThis.process.env.API_KEY', 'globalThis.process?.env?.API_KEY', 'window.process.env.API_KEY', "process['env'].API_KEY", 'process?.["env"]?.API_KEY']) {
    expect(at(`const k = ${read}`), read).toEqual(["process.env runs in the browser here, where it doesn't exist: read API_KEY"])
  }
  expect(at('const { env } = process'), 'destructured').toEqual(["process.env runs in the browser here, where it doesn't exist: read it"])
  expect(at('const p = globalThis.process'), 'aliased').toEqual(["process.env runs in the browser here, where it doesn't exist: read it"])
  // Not reads of the environment
  for (const fine of ["typeof process !== 'undefined'", 'const v = process.versions', 'const x = obj.process.env.Y', "globalThis.process?.env?.NODE_ENV === 'production'", "const s = 'process.env.KEY'"]) expect(at(fine), fine).toEqual([])
})

test('server-env-in-browser reads code, not comments or text: a mention in a string or comment is fine', () => {
  const source = `<script>
  // set process.env.API_KEY on the server
  const help = "Set process.env.API_KEY and import.meta.env.SECRET on the server"
  const shown = \`token: \${process.env.TOKEN}\`
  const other = config.process.env.X
  let n = state(0)
</script>
<button (click)="n++">{{ n }} {{ help }} {{ shown }} {{ other }}</button>
`
  expect(lint(source, file).filter((m) => m.rule === 'server-env-in-browser').map((m) => `${m.line}:${m.column}`)).toEqual(['4:27'])
})

test("server-env-in-browser takes the project's envPrefix: those variables reach the browser too", () => {
  const source = '<script>\n  const url = import.meta.env.PUBLIC_API_URL + import.meta.env.VITE_OTHER\n  let n = state(0)\n</script>\n<p>{{ n }} {{ url }}</p>\n'
  const found = lint(source, file, {}, [], { envPrefix: 'PUBLIC_' }).filter((m) => m.rule === 'server-env-in-browser')
  expect(found.map((m) => `${m.line}:${m.column}`)).toEqual(['2:48'])
  expect(found[0]!.message).toBe('import.meta.env.VITE_OTHER is never sent to the browser (only PUBLIC_ variables are): read it in <script server> or a load(), or name it PUBLIC_VITE_OTHER')
})

test("#909: @transition's arguments around an @await read names too", () => {
  const source = "@input speed: number = 200\n<script>\n  let job = state(Promise.resolve(1))\n</script>\n<div>\n  @transition ('fade', { duration: speed }) { @await (job) { <p>…</p> } @then (v) { <p>{{ v }}</p> } }\n</div>\n"
  expect(lint(source, file).filter((m) => m.rule === 'unused-input')).toEqual([])
})

test("@transition's arguments around a @for read names too", () => {
  const source = "@input speed: number = 200\n<script>\n  let xs = state([1])\n</script>\n<ul>\n  @transition ('list', { duration: speed }) { @for (x of xs; track x) { <li>{{ x }}</li> } }\n</ul>\n"
  expect(lint(source, file).filter((m) => m.rule === 'unused-input')).toEqual([])
})

test('unused-import: a name spread into an array or object (...name) is used', () => {
  const source = "@import { base } from '../data.ts'\n<script>\n  let all = state([...base, 4])\n</script>\n<p>{{ all.length }}</p>\n"
  expect(lint(source, file).filter((m) => m.rule === 'unused-import')).toEqual([])
  // A property of that name on something else still isn't a read of it.
  expect(lint("@import { base } from '../data.ts'\n<script>\n  let x = state(obj.base)\n</script>\n<p>{{ x }}</p>\n", file).filter((m) => m.rule === 'unused-import')).toHaveLength(1)
})

test('factory-shadow: a script name that hides a factory it calls (the compiler reads the call as the factory)', () => {
  const source = `<script lang="ts">
  import { model } from './store.ts'
  import { context as ctx } from './ctx.ts'
  function events(): void {}
  const { props } = { props: 1 }
  const p = props<{ a: string }>()
  let value = model<string>(() => '')
  const emit = events<{ go: number }>()
</script>
<p (click)="emit('go', 1)">{{ p.a }} {{ value }} {{ ctx }}</p>
`
  const found = lint(source, file).filter((m) => m.rule === 'factory-shadow')
  expect(found.map((m) => `${m.line}:${m.column} ${m.severity}`)).toEqual(['2:12 error', '4:12 error', '5:11 error'])
  expect(found[0]!.message).toBe("the script's model (an import) hides the factory: model(…) here is still the factory, so the import is never what it calls. Rename it (import { model as other })")
  expect(found[1]!.message).toContain("the script's events (a function)")
  expect(found[2]!.message).toContain("the script's props (a variable)")
  // ctx (renamed from context) hides nothing, and the script calls no context()
})

test('factory-shadow: the documented forms, and a name the script never calls as a factory, are fine', () => {
  const documented = `<script lang="ts">
  const props = props<{ title: string }>()
  const emit = events<{ close: void }>()
  let open = model<boolean>(() => false)
</script>
<h2 (click)="emit('close'); open = !open">{{ props.title }}</h2>
`
  expect(lint(documented, file).filter((m) => m.rule === 'factory-shadow')).toEqual([])
  // A name like a factory the script doesn't call: nothing's hidden.
  expect(lint('<script>\n  const context = { a: 1 }\n</script>\n<p>{{ context.a }}</p>\n', file).filter((m) => m.rule === 'factory-shadow')).toEqual([])
  // A script it can't parse is left alone (the compiler reports it).
  expect(lint('<script>\n  import { model } from \'./x\'\n  let a = (\n</script>\n<p></p>\n', file).filter((m) => m.rule === 'factory-shadow')).toEqual([])
})

test('factory-shadow: an import is judged by its local name (renamed, default and namespace imports)', () => {
  const source = (imp: string) => `<script lang="ts">\n  ${imp}\n  let value = model<string>(() => '')\n</script>\n<p>{{ value }}</p>\n`
  const found = (imp: string) => lint(source(imp), file).filter((m) => m.rule === 'factory-shadow').map((m) => `${m.line}:${m.column}`)
  expect(found("import { model as modelX } from './x.ts'")).toEqual([]) // renamed away: model() is the factory, nothing hidden
  expect(found("import { store as model } from './x.ts'")).toEqual(['2:21']) // renamed to model
  expect(found("import model from './x.ts'")).toEqual(['2:10'])
  expect(found("import * as model from './x.ts'")).toEqual(['2:15'])
})

test('factory-shadow (#944): the new names too, defProps(), defModel(), defEvents() and defContext()', () => {
  const source = `<script lang="ts">
  import { defProps } from './store.ts'
  function defEvents(): void {}
  const props = defProps<{ a: string }>()
  let value = defModel<string>(() => '')
  const emit = defEvents<{ go: number }>()
</script>
<p (click)="emit('go', 1)">{{ props.a }} {{ value }}</p>
`
  const found = lint(source, file).filter((m) => m.rule === 'factory-shadow')
  expect(found.map((m) => `${m.line}:${m.column} ${m.severity}`)).toEqual(['2:12 error', '3:12 error'])
  expect(found[0]!.message).toContain("the script's defProps (an import) hides the factory")
})

test('deprecated-factory (#944): an old factory name warns where it is called, naming the new one, with a fix', async () => {
  const { applyFixes, compile } = await import('../../src/compiler/index.ts')
  const source = `<script lang="ts">
  import { themeKey } from './keys.ts'
  const props = props<{ a: string }>()
  let value = model<string>(() => '')
  const emit = events<{ go: number }>()
  const theme = context(themeKey, () => 'light')
</script>
<p (click)="emit('go', 1)">{{ props.a }} {{ value }} {{ theme }}</p>
`
  const found = lint(source, file).filter((m) => m.rule === 'deprecated-factory')
  expect(found.map((m) => `${m.line}:${m.column} ${m.severity}`)).toEqual(['3:17 warning', '4:15 warning', '5:16 warning', '6:17 warning'])
  expect(found[0]!.message).toBe('props() is now defProps(): const props = defProps<T>() (clarusjs migrate renames it)')
  const fixed = applyFixes(source, found)
  expect(fixed).toContain('const props = defProps<{ a: string }>()\n  let value = defModel<string>(() => \'\')\n  const emit = defEvents<{ go: number }>()\n  const theme = defContext(themeKey')
  expect(lint(fixed, file).filter((m) => m.rule === 'deprecated-factory')).toEqual([])
  expect(compile(fixed, { file, target: 'server', clientUrl: '/x.js' }).warnings).toEqual([])
  // A script that declares the new name itself: no fix (it would hide the factory)
  const own = lint('<script lang="ts">\n  import { defProps } from \'./t.ts\'\n  const props = props<{ a: string }>()\n</script>\n<p>{{ props.a }}{{ defProps }}</p>\n', file).filter((m) => m.rule === 'deprecated-factory')
  expect(own.length).toBe(1)
  expect(own[0]!.fix).toBeUndefined()
})

test('#832 event-name: (window:x) and (document:x) listen on the element, and never fire', () => {
  const source = `<script>
  let n = state(0)
</script>
<div (window:resize)="n++" (document:keydown.esc)="n = 0" (cl:dismiss)="n++">
  <button (click)="n++">a</button>
</div>
`
  expect(lint(source, file).filter((m) => m.rule === 'event-name').map((m) => `${m.line}:${m.column} ${m.severity} ${m.message}`)).toEqual([
    '4:6 warning (window:resize) never fires: it listens on this element. Add the listener to window in the script, see https://clarusjs.com/guide/events#the-window-and-the-document',
    '4:28 warning (document:keydown) never fires: it listens on this element. Add the listener to document in the script, see https://clarusjs.com/guide/events#the-window-and-the-document',
  ])
})

test('#832 event-name: (document:keydown) on a component or a custom element is its own event, not a warning', () => {
  const source = `@import fancyButton from './fancy-button.tscl'
<script>
  let n = state(0)
</script>
<div>
  <fancy-button (document:keydown)="n++" />
  <fancyButton (window:resize)="n++" />
  <my-widget (document:keydown)="n++"></my-widget>
</div>
`
  expect(lint(source, file).filter((m) => m.rule === 'event-name')).toEqual([])
})

test('#832 event-name: a misspelled DOM event on an HTML element, with the name it likely meant', () => {
  const source = `@import fancyButton from './fancy-button.tscl'
<script>
  let n = state(0)
</script>
<div>
  <button (clik)="n++" (onclick)="n++" (keyDown.enter)="n++" (click.prevent)="n++">a</button>
  <input (inptu)="n++" (change)="n++" (cl:dismiss)="n++" (rate)="n++" (select)="n++" />
  <my-widget (clik)="n++"></my-widget>
  <fancyButton (clik)="n++" />
</div>
`
  const found = lint(source, file, { 'multi-word-name': 'off', 'unused-import': 'off' }).filter((m) => m.rule === 'event-name')
  expect(found.map((m) => `${m.line}:${m.column} ${m.severity} ${m.message}`)).toEqual([
    '6:11 warning <button> gets no event named "clik": did you mean (click)?',
    '6:24 warning <button> gets no event named "onclick": did you mean (click)?',
    '6:40 warning <button> gets no event named "keyDown": did you mean (keydown)?',
    '7:10 warning <input> gets no event named "inptu": did you mean (input)?',
  ])
})

// #1036: inside a nested @for, $first, $last, $even, $odd and $count are the inner loop's.
const outerRow = (source: string) => lint(source, file).filter((m) => m.rule === 'for-outer-row').map((m) => `${m.line}:${m.column} ${m.message}`)

test('for-outer-row: an inner row that reads nothing of its own uses $first: the outer row\'s was meant', () => {
  const source = `@for (section of sections; track section.id) {
  @for (step of section.steps; track $index) {
    @if ($first) { <span class="new">New</span> }
  }
}
`
  expect(outerRow(source)).toEqual([
    "3:10 $first here is the inner @for's (over section.steps), not the outer row's: this row reads neither step nor $index. For the outer row's, name it in that loop's header, @for (section of sections; …; let first = $first), and use first",
  ])
  expect(lint(source, file).find((m) => m.rule === 'for-outer-row')!.severity).toBe('warning')
})

test('for-outer-row: an inner row reading its item or $index styles its own rows, and an outermost loop is its own', () => {
  const quiet = [
    // separators and dividers between an inner list's rows
    `@for (post of posts; track post.id) { <p>@for (tag of post.tags; track tag) { {{ tag }}@if (!$last) {, } }</p> }`,
    `@for (g of groups; track g.id) { @for (item of g.items; track item.id) { @if (!$first) { <hr /> } <a [href]="item.url">{{ item.name }}</a> } }`,
    // the inner row's own first, striped rows, a count
    `@for (s of sections; track s.id) { <ol>@for (step of s.steps; track $index) { <li [class.first]="$first" [class.odd]="$odd">{{ step }}</li> }</ol> }`,
    `@for (s of sections; track s.id) { @for (x of s.xs; track x) { <i>{{ $index + 1 }} of {{ $count }}</i> } }`,
    // a loop deeper down reads the inner item
    `@for (s of sections; track s.id) { @for (step of s.steps; track step.id) { @if ($first) { <h3>Steps</h3> } @for (x of step.items; track x) { <i>{{ x }}</i> } } }`,
    // an outermost loop
    `@for (step of steps; track $index) { @if ($first) { <span>New</span> } }`,
    // the inner loop names its own: its author knows whose they are
    `@for (s of sections; track s.id) { @for (step of s.steps; track $index; let f = $first) { @if (f) { <span>New</span> } } }`,
    // in a string, not a read
    `@for (s of sections; track s.id) { @for (step of s.steps; track $index) { <i title="$first">x</i> } }`,
    // the outer row's, through its alias
    `@for (s of sections; track s.id; let first = $first) { @for (step of s.steps; track $index) { @if (first) { <span>New</span> } } }`,
  ]
  for (const source of quiet) expect(outerRow(source), source).toEqual([])
})

test('for-outer-row: the innermost loop of three is checked against its own item', () => {
  const source = `@for (a of as; track a) { @for (b of a.bs; track b) { {{ b }} @for (c of b.cs; track c) { <hr [class.wide]="$last" /> } } }`
  expect(outerRow(source)).toEqual([
    "1:95 $last here is the inner @for's (over b.cs), not the outer row's: this row reads neither c nor $index. For the outer row's, name it in that loop's header, @for (b of a.bs; …; let last = $last), and use last",
  ])
})

test('LintRule names every built-in rule, and only those', () => {
  // satisfies: each LintRule is listed, and nothing else; the test: each is a built-in rule, and each built-in is listed.
  const named = { 'unused-input': 1, 'variant-selector': 1, 'unused-import': 1, 'img-alt': 1, 'label-field': 1, 'accessible-name': 1, 'one-root': 1, 'multi-word-name': 1, 'for-shadow': 1, 'for-outer-row': 1, 'factory-shadow': 1, 'deprecated-factory': 1, 'server-env-in-browser': 1, 'event-name': 1, 'attribute-name': 1, 'non-reactive-update': 1, 'html-nesting': 1, 'script-css-import': 1, 'state-snapshot': 1, 'spread-shadowed': 1, 'foreign-store': 1, 'browser-global': 1 } satisfies Record<LintRule, 1>
  expect(Object.keys(named).sort()).toEqual(lintRules.map((r) => r.name).sort())
})

test('#1048: TypeScript in template expressions (x!, as, satisfies) counts as reads, and breaks no rule', () => {
  const src = "<script lang=\"ts\">\n  const { user, size } = defProps<{ user?: { name: string }; size: unknown }>()\n  let t = state('')\n</script>\n<p (click)=\"t = ($event.target as HTMLElement).id\" [title]=\"size as string\">{{ user!.name }}{{ t satisfies string }}</p>\n"
  expect(lint(src, 'src/components/user-name.tscl')).toEqual([])
})

test('#831 attribute-name: an unknown name on an HTML element, with the name it likely meant', () => {
  const source = `<div tabindx="0" [hiden]="false" title="a {{ 1 }}" data-x="1" aria-label="x" [class.on]="true" [style.color]="'red'" [use]="f">
  <my-el whatever="1"></my-el>
  <svg viewBox="0 0 1 1"><path d="M0" stroke-width="2" /></svg>
  <input enterkeyhint="go" popovertarget="p" onclick="x()" />
  <meta property="og:title" content="x" />
</div>
`
  expect(lint(source, file).filter((m) => m.rule === 'attribute-name').map((m) => `${m.line}:${m.column} ${m.message}`)).toEqual([
    '1:6 <div> has no attribute "tabindx": did you mean tabindex? for your own data, use data-tabindx',
    '1:18 <div> has no attribute "hiden": did you mean hidden? for your own data, use data-hiden',
  ])
})

test('#831 attribute-name: JSX and camelCase names, with a fix to the HTML name', () => {
  const source = `<label className="a" htmlFor="b" [ariaLabel]="'c'" dataId="d" tabIndex="0" readOnly>x</label>\n`
  const messages = lint(source, file).filter((m) => m.rule === 'attribute-name')
  expect(messages.map((m) => `${m.line}:${m.column} ${m.message}`)).toEqual([
    '1:8 <label> has no attribute "className": write class',
    '1:22 <label> has no attribute "htmlFor": write for',
    '1:34 <label> has no attribute "ariaLabel": write aria-label',
    '1:52 <label> has no attribute "dataId": write data-id',
  ]) // tabIndex and readOnly are tabindex and readonly: HTML ignores the case
  expect(applyFixes(source, messages)).toBe(`<label class="a" for="b" [aria-label]="'c'" data-id="d" tabIndex="0" readOnly>x</label>\n`)
})

test('#831 attribute-name: xlink:href becomes href (the browser reads only the namespaced one, which an island can\'t set)', () => {
  const source = `<svg><use xlink:href="#a" /><use [xlink:href]="'#b'" /></svg>\n`
  const messages = lint(source, file).filter((m) => m.rule === 'attribute-name')
  expect(messages.map((m) => `${m.line}:${m.column} ${m.message}`)).toEqual([
    '1:11 xlink:href is deprecated: write href (SVG 2), which islands update too',
    '1:34 xlink:href is deprecated: write href (SVG 2), which islands update too',
  ])
  expect(applyFixes(source, messages)).toBe(`<svg><use href="#a" /><use [href]="'#b'" /></svg>\n`)
})

test('#2025 attribute-name: no fix when the element has the HTML name already (it would write it twice)', () => {
  const source = `<p class="a" className="b">x</p><label for="a" htmlFor="b">x</label><svg><a href="/x" xlink:href="/y">x</a></svg>\n`
  const messages = lint(source, file).filter((m) => m.rule === 'attribute-name')
  expect(messages.map((m) => m.message)).toEqual([
    '<p> has no attribute "className", and it has class already: remove it',
    '<label> has no attribute "htmlFor", and it has for already: remove it',
    'xlink:href is deprecated, and this element has href already: remove it',
  ])
  expect(applyFixes(source, messages)).toBe(source)
})

test('#2025 review attribute-name: an event named like the attribute is no attribute, so the fix stays', () => {
  const source = `<script>let n = state(0)</script>\n<p (class)="n++" className="b">x</p><svg><a (href)="n++" xlink:href="/y">x</a></svg>\n`
  const messages = lint(source, file).filter((m) => m.rule === 'attribute-name')
  expect(applyFixes(source, messages)).toBe(`<script>let n = state(0)</script>\n<p (class)="n++" class="b">x</p><svg><a (href)="n++" href="/y">x</a></svg>\n`)
})

test('#831 attribute-name: an aria-* name ARIA doesn\'t have, on any element', () => {
  const source = `<div aria-lable="x" [aria-labeledby]="'a'" aria-label="ok" aria-braillelabel="ok"><my-el aria-hiden="true"></my-el></div>\n`
  expect(lint(source, file).filter((m) => m.rule === 'attribute-name').map((m) => `${m.line}:${m.column} ${m.message}`)).toEqual([
    '1:6 "aria-lable" is not an ARIA attribute: did you mean aria-label?',
    '1:21 "aria-labeledby" is not an ARIA attribute: did you mean aria-labelledby?',
    '1:90 "aria-hiden" is not an ARIA attribute: did you mean aria-hidden?',
  ])
})

test('#1247 attribute-name: a binding to a DOM property with no attribute ([indeterminate], [srcObject]) is not flagged; the same name as an attribute is', () => {
  const source = `<div><input type="checkbox" [indeterminate]="true" /><video [srcObject]="null"></video><audio [srcobject]="null"></audio>
<input type="checkbox" indeterminate /></div>
`
  expect(lint(source, file).filter((m) => m.rule === 'attribute-name').map((m) => `${m.line}:${m.column} ${m.message}`)).toEqual([
    '2:24 <input> has no attribute "indeterminate": for your own data, use data-indeterminate',
  ])
})

const unnotified = (source: string) => lint(source, file).filter((m) => m.rule === 'non-reactive-update').map((m) => `${m.line}:${m.column} ${m.severity} ${m.message}`)

test('non-reactive-update (#883 S3): a plain let a function or handler changes, shown by the template, is a warning', () => {
  expect(unnotified('<script>\n  let n = 0\n  function inc() { n++ }\n</script>\n<p>{{ n }}</p><button (click)="inc()">+</button>')).toEqual([
    "2:7 warning n changes but isn't state(), so the page won't show the change: let n = state(0)",
  ])
  // Written by a handler, or bound two ways
  expect(unnotified('<script>let n = 0; let s</script><p [title]="s">{{ n }}</p><button (click)="n = n + 1">+</button><input [(value)]="s">')).toEqual([
    "1:13 warning n changes but isn't state(), so the page won't show the change: let n = state(0)",
    "1:24 warning s changes but isn't state(), so the page won't show the change: let s = state()",
  ])
})

test('non-reactive-update: state, a let set only at setup, a let the template never shows and a shadowed name are fine', () => {
  expect(unnotified('<script>let n = state(0); function inc() { n++ }</script><p>{{ n }}</p><button (click)="inc()">+</button>')).toEqual([])
  expect(unnotified('<script>let n = 0; n = 5; const items = []</script><p>{{ n }}</p>')).toEqual([])
  expect(unnotified('<script>let timer; function start() { timer = setTimeout(() => {}, 1) }</script><button (click)="start()">go</button>')).toEqual([])
  expect(unnotified('<script>let n = 0; function f(n) { n++ }</script><p>{{ n }}</p><button (click)="f(1)">+</button>')).toEqual([])
})

test('non-reactive-update: a let read only in a callback the template holds is read when it runs, not shown', () => {
  expect(unnotified('<script>let el; const keep = (x) => { el = x }</script><p [use]="keep">a</p><p [use]="(x) => f(x, el)">b</p>')).toEqual([])
})

test('non-reactive-update: a let read in a callback the expression runs as it renders (map, filter…) is shown', () => {
  expect(unnotified('<script>let n = 0; function inc() { n++ }</script><p>{{ [0].map(() => n).join() }}</p><button (click)="inc()">+</button>')).toHaveLength(1)
})

test('non-reactive-update: a name an @then, @catch, @for row or slot fill binds is its own, not the script\'s', () => {
  const script = '<script>let n = 0; function inc() { n++ }</script><button (click)="inc()">+</button>'
  expect(unnotified(`${script}@await (p) { } @then (n) { <p>{{ n }}</p> } @catch (n) { <p>{{ n }}</p> }`)).toEqual([])
  expect(unnotified(`${script}<ul>@for (n of xs; track n) { <li>{{ n }}</li> }</ul><ul>@for (x of xs; track x; let n = $index) { <li>{{ n }}</li> }</ul>`)).toEqual([])
  expect(unnotified(`${script}<List>@slot('row', { n }) { <b>{{ n }}</b> }</List>`)).toEqual([])
  // outside them it is the script's
  expect(unnotified(`${script}@await (p) { } @then (v) { <p>{{ n }}</p> }`)).toHaveLength(1)
  expect(unnotified(`${script}<ul>@for (n of xs; track n) { <li>a</li> } @empty { {{ n }} }</ul>`)).toHaveLength(1)
})

test('non-reactive-update (#1137): a handler\'s write inside a block that binds the name is to the block\'s, not the script\'s', () => {
  const script = '<script>let n = 0</script><p>{{ n }}</p>'
  expect(unnotified(`${script}@await (p) { } @then (n) { <button (click)="n = 1">a</button> } @catch (n) { <button (click)="n++">b</button> }`)).toEqual([])
  expect(unnotified(`${script}<ul>@for (n of xs; track n) { <li (click)="n = 1">a</li> }</ul><ul>@for (x of xs; track x; let n = $index) { <li (click)="n = 1">b</li> }</ul>`)).toEqual([])
  expect(unnotified(`${script}<List>@slot('row', { n }) { <input [(value)]="n"> }</List>`)).toEqual([])
  // outside them it is the script's
  expect(unnotified(`${script}@await (p) { } @then (v) { <button (click)="n = 1">a</button> }`)).toHaveLength(1)
  expect(unnotified(`${script}<ul>@for (n of xs; track n) { <li>a</li> } @empty { <button (click)="n = 1">b</button> }</ul>`)).toHaveLength(1)
})

const nesting = (source: string) => lint(source, file).filter((m) => m.rule === 'html-nesting').map((m) => `${m.line}:${m.column} ${m.severity} ${m.message}`)

test('html-nesting (#1127): a block element inside <p> closes it, through blocks and inline elements', () => {
  expect(nesting('<p>\n  <div>a</div>\n</p>')).toEqual([
    '2:3 warning <div> (line 2) inside <p> (line 1): the browser closes the <p> before the <div>, so the <div> and what follows end up after it (and the </p> adds an empty <p>). Make the outer element a <div>',
  ])
  // through @if, @for, @await, an inline element, <slot> fallback and <fragment>
  expect(nesting('<p>@if (a) { <ul></ul> }</p><p>@for (x of xs; track x) { <span><h2>x</h2></span> }</p><p>@await (p) { <table></table> }</p><p><slot><section></section></slot></p><p><fragment><p>x</p></fragment></p>').map((m) => m.slice(0, 40))).toEqual([
    '1:14 warning <ul> (line 1) inside <p> (l',
    '1:64 warning <h2> (line 1) inside <p> (l',
    '1:103 warning <table> (line 1) inside <p',
    '1:133 warning <section> (line 1) inside ',
    '1:176 warning <p> (line 1) inside <p> (l',
  ])
})

test('html-nesting: <a> in <a>, <button> in <button>, <form> in <form>, a heading in a heading, <li> in <li>', () => {
  expect(nesting('<a href="/a">\n  <span><a href="/b">b</a></span>\n</a>')).toEqual([
    '2:9 warning <a> (line 2) inside <a> (line 1): links can\'t nest, so the browser closes the outer <a> before the inner one. Move the inner link out',
  ])
  expect(nesting('<button><b><button>x</button></b></button>')).toEqual([
    "1:12 warning <button> (line 1) inside <button> (line 1): buttons can't nest, so the browser closes the outer <button> before the inner one. Move the inner button out",
  ])
  expect(nesting('<form>\n  <div><form></form></div>\n</form>')).toEqual([
    "2:8 warning <form> (line 2) inside <form> (line 1): forms can't nest, so the browser ignores the inner <form> tag: its fields belong to the outer form, and its attributes (action, method) and events are lost",
  ])
  expect(nesting('<h2><h3>x</h3></h2>')).toEqual([
    '1:5 warning <h3> (line 1) inside <h2> (line 1): the browser closes the <h2> before the <h3>, so they become siblings',
  ])
  expect(nesting('<ul><li><div><li>x</li></div></li></ul><dl><dt><dd>x</dd></dt></dl>')).toEqual([
    '1:14 warning <li> (line 1) inside <li> (line 1) with no list between: the browser closes the outer <li> before the inner one, so they become siblings. Put a <ul> or <ol> around the inner one',
    '1:48 warning <dd> (line 1) inside <dt> (line 1) with no list between: the browser closes the <dt> before the <dd>, so they become siblings. Put a <dl> around the inner one',
  ])
})

test('html-nesting: table parts outside a table are dropped; other elements straight in a table are moved out of it', () => {
  expect(nesting('<div>\n  <tr><td>x</td></tr>\n</div>')).toEqual([
    '2:3 warning <tr> (line 2) inside <div> (line 1), outside a table: the browser ignores the <tr> tag (its content stays, without it). A <tr> goes inside <table>, <thead>, <tbody> or <tfoot>',
  ])
  expect(nesting('<table><tbody>@for (x of xs; track x) { <div>{{ x }}</div> }</tbody></table>')).toEqual([
    '1:41 warning <div> (line 1) inside <tbody> (line 1): the browser moves it out of the table, to just before it. Only <tr> rows go straight inside <tbody>',
  ])
  expect(nesting('<table><tbody><tr><span>x</span><td><tr></tr></td></tr></tbody></table>')).toEqual([
    '1:19 warning <span> (line 1) inside <tr> (line 1): the browser moves it out of the table, to just before it. Only <td> and <th> cells go straight inside <tr>',
    '1:37 warning <tr> (line 1) inside <td> (line 1): the browser moves it out of the <td>. A <tr> goes inside <table>, <thead>, <tbody> or <tfoot>',
  ])
})

test('html-nesting: a row straight in <table> or a cell straight in <tbody> gets a wrapper the parser adds', () => {
  expect(nesting('<table>\n  <tr><td>x</td></tr>\n</table><table><tbody><td>x</td></tbody></table><table><th>h</th><col /></table>')).toEqual([
    "2:3 warning <tr> (line 2) straight inside <table> (line 1): the browser adds a <tbody> around it, so the page's table isn't the template's. Write the <tbody> in the template",
    "3:23 warning <td> (line 3) straight inside <tbody> (line 3): the browser adds a <tr> around it, so the page's table isn't the template's. Write the <tr> in the template",
    "3:56 warning <th> (line 3) straight inside <table> (line 3): the browser adds a <tbody> and a <tr> around it, so the page's table isn't the template's. Write the <tbody> and <tr> in the template",
    "3:66 warning <col> (line 3) straight inside <table> (line 3): the browser adds a <colgroup> around it, so the page's table isn't the template's. Write the <colgroup> in the template",
  ])
  // rows a block renders straight in <table>: in an island, the compiler's error already (#842)
  expect(nesting('<table>@for (r of rows; track r) { <tr><td>{{ r }}</td></tr> }</table>')).toEqual([])
})

test('html-nesting: what the parser keeps as written is fine', () => {
  const quiet = [
    // inline content in <p>; a <div> in a <button> in a <p> (the button is a boundary); a list item in a nested list
    '<p><span><b>a</b></span><button><div>x</div></button></p>',
    '<ul><li><ul><li>x</li></ul></li></ul><dl><div><dt>a</dt><dd>b</dd></div></dl>',
    // a link in a cell of a table in a link (td is a marker), a form inside <template>, a whole table
    '<a href="/"><table><tbody><tr><td><a href="/b">b</a></td></tr></tbody></table></a>',
    '<form><template><form></form></template></form>',
    '<table><caption>c</caption><colgroup><col /></colgroup><thead><tr><th>h</th></tr></thead><tbody><tr><td><div>x</div></td></tr></tbody></table>',
    // a component's root may be a row or a cell: its parent is the page that uses it
    '<tr><td>x</td></tr>',
    '@for (x of xs; track x) { <td>{{ x }}</td> }',
    // components and custom elements: what they render, and where, is theirs
    "@import uiCard from './ui-card.tscl'\n<p><ui-card><div>x</div></ui-card><x-el><div>y</div></x-el></p><table><tbody><ui-card /></tbody></table>",
    // SVG, raw text and <template> content
    '<p><svg><g><text>x</text></g></svg></p><p><textarea>&lt;div&gt;</textarea></p><table><template><div>x</div></template></table>',
    // a button in a link: the parser keeps it (not this rule's business)
    '<a href="/"><button>x</button></a>',
  ]
  for (const source of quiet) expect(nesting(source), source).toEqual([])
})

const cssImports = (source: string) => lint(source, 'src/components/ui-card.tscl').filter((m) => m.rule === 'script-css-import').map((m) => `${m.line}:${m.column} ${m.severity} ${m.message}`)

test('script-css-import (#1127): a stylesheet imported in a <script> is never linked into a page', () => {
  expect(cssImports("<script lang=\"ts\">\n  import './card.css'\n  import \"../theme.scss?used\"\n</script>\n<div>x</div>")).toEqual([
    "2:3 warning './card.css' is imported in the script, where no page links it: import it in the template instead, @import './card.css' (each page that uses the component links it)",
    "3:3 warning '../theme.scss?used' is imported in the script, where no page links it: a template @import takes CSS, so compile it to a .css file and @import that",
  ])
  expect(cssImports("<script server>\n  import 'x.less'\n</script>\n<div>x</div>")).toHaveLength(1)
})

test('script-css-import: an import that gives a value of its own (?inline, ?url, ?raw) is the script\'s', () => {
  expect(cssImports("<script>\n  import css from './a.css?inline'\n  import url from './a.css?url'\n  import './a.css?inline'\n  import './a.css?raw'\n  import './a.ts'\n  const s = 'import \"./x.css\"'\n</script>\n<div>x</div>")).toEqual([])
})

test('script-css-import (#827): a CSS module or another import with a binding still leaves its stylesheet unlinked', () => {
  expect(cssImports("<script lang=\"ts\">\n  import s from './card.module.css'\n  import * as t from \"./theme.module.scss\"\n  import { a } from './plain.css'\n  import type { X } from './types.module.css'\n</script>\n<div>x</div>")).toEqual([
    "2:3 warning './card.module.css' is a CSS module imported in the script: its class names work, but no page links its stylesheet, so they style nothing. Use a <style scoped> block, or @import a .css file in the template",
    "3:3 warning './theme.module.scss' is a CSS module imported in the script: its class names work, but no page links its stylesheet, so they style nothing. Use a <style scoped> block, or @import a .css file in the template",
    "4:3 warning './plain.css' is imported in the script, where no page links it: import it in the template instead, @import './plain.css' (each page that uses the component links it)",
  ])
})

const snapshot = (source: string) => lint(source, file).filter((m) => m.rule === 'state-snapshot')
const said = (source: string) => snapshot(source).map((m) => `${m.line}:${m.column} ${m.severity} ${m.message}`)

test('state-snapshot (#883 S2): a top-level value worked out once from a signal and shown by the template is a warning, fixed with derived()', () => {
  const src = '<script>\n  let count = state(1)\n  const doubled = count * 2\n</script>\n<p>{{ doubled }}</p><button (click)="count++">+</button>'
  expect(said(src)).toEqual([
    "3:9 warning doubled is worked out once from count, so the page won't follow count's changes: const doubled = derived(() => count * 2)",
  ])
  expect(applyFixes(src, snapshot(src))).toContain('const doubled = derived(() => count * 2)')
  // from a derived or shared value too, in a let never written, and a reading through a member or a call
  // a function of its own named form is a function like any other
  expect(said('<script>const form = (x) => x; let n = state(1); const f = form(n)</script><p>{{ f }}</p>')).toHaveLength(1)
  expect(said('<script>let n = state([1]); const total = derived(() => n.length); let label = `${total} items`; const first = n[0]; const big = Math.max(...n)</script><p>{{ label }} {{ first }} {{ big }}</p>')).toEqual([
    "1:72 warning label is worked out once from total, so the page won't follow total's changes: let label = derived(() => `${total} items`)",
    "1:104 warning first is worked out once from n, so the page won't follow n's changes: const first = derived(() => n[0])",
    "1:124 warning big is worked out once from n, so the page won't follow n's changes: const big = derived(() => Math.max(...n))",
  ])
})

test('state-snapshot: reads inside functions, signals\' own initialisers, values the template never shows and written lets are fine', () => {
  const ok = [
    '<script>let n = state(1); const show = () => n * 2</script><p>{{ show() }}</p>', // read when called
    '<script>let n = state(1); let m = state(n * 2); const d = derived(() => n + 1)</script><p>{{ m }} {{ d }}</p>', // copying is the pattern
    '<script>let n = state(1); const start = n</script><p>{{ n }}</p><button (click)="console.log(start)">x</button>', // not shown
    '<script>let n = state(1); let shown = n; function reset() { shown = 0 }</script><p>{{ shown }}</p><button (click)="reset()">r</button>', // non-reactive-update's
    '<script>const fmt = (x) => x; const n = 2; const label = fmt(n)</script><p>{{ label }}</p>', // no signal
    // form(x) from clarusjs/forms takes the signal itself and follows it (under another name too)
    "<script>import { form } from 'clarusjs/forms'\nlet order = state({ a: '' }); const f = form(order)</script><p>{{ f.valid }}</p>",
    "<script>import { form as engine } from 'clarusjs/forms'\nlet order = state({ a: '' }); const f = engine(order)</script><p>{{ f.valid }}</p>",
  ]
  for (const src of ok) expect(said(src), src).toEqual([])
})

test('state-snapshot review: the fix wraps the initialiser where it is, keeping its TypeScript', () => {
  // the name starts like the signal: the initialiser is found by position, not by searching for its text
  const src = '<script>\n  let n = state(1)\n  const n2 = n\n</script>\n<p>{{ n2 }}</p><button (click)="n++">+</button>'
  expect(applyFixes(src, snapshot(src))).toContain('const n2 = derived(() => n)')
  const ts = '<script lang="ts">\n  let n = state(1)\n  const make = <T,>(x: T): T => x\n  const box = make<number>(n as number)\n</script>\n<p>{{ box }}</p><button (click)="n++">+</button>'
  expect(applyFixes(ts, snapshot(ts))).toContain('const box = derived(() => make<number>(n as number))')
  expect(said(ts)[0]).toContain('derived(() => make<number>(n as number))')
})

test('state-snapshot review: a signal passed to form() inside another value is the signal itself, followed', () => {
  expect(said("<script>import { form } from 'clarusjs/forms'\nlet values = state({ a: '' }); const holder = { form: form(values) }</script><p>{{ holder.form.dirty }}</p>")).toEqual([])
  // other reads in the same initialiser still count
  expect(said("<script>import { form } from 'clarusjs/forms'\nlet values = state({ a: '' }); let n = state(1); const holder = { form: form(values), n: n + 1 }</script><p>{{ holder.n }}</p>")).toHaveLength(1)
})

test('state-snapshot review 2: an assertion after the initialiser and an object literal stay whole in the fix', () => {
  const as = '<script lang="ts">\n  let n = state(1)\n  const box = n as number\n</script>\n<p>{{ box }}</p><button (click)="n++">+</button>'
  expect(applyFixes(as, snapshot(as))).toContain('const box = derived(() => n as number)')
  const obj = '<script>\n  let n = state(1)\n  const o = { n }\n</script>\n<p>{{ o.n }}</p><button (click)="n++">+</button>'
  expect(applyFixes(obj, snapshot(obj))).toContain('const o = derived(() => ({ n }))')
})

test('state-snapshot review 2: form() with options still lets other reads in the initialiser count', () => {
  expect(said("<script>import { form } from 'clarusjs/forms'\nlet values = state({ a: '' }); let n = state(1); const holder = { form: form(values, { show: 'blur' }), n: n + 1 }</script><p>{{ holder.n }}</p>")).toHaveLength(1)
})

test('state-snapshot review 3: an assertion over several lines stays whole; only form()\'s first argument is the signal', () => {
  const ml = '<script lang="ts">\n  let n = state(1)\n  const box = n as {\n    value: number\n  }\n  const other = 1\n</script>\n<p>{{ box }}</p><button (click)="n++">+</button>'
  expect(applyFixes(ml, snapshot(ml))).toContain('const box = derived(() => n as {\n    value: number\n  })\n  const other = 1')
  expect(said("<script>import { form } from 'clarusjs/forms'\nlet values = state({ a: '' }); let opts = state({}); const holder = { form: form(values, opts) }</script><p>{{ holder.form }}</p>")).toHaveLength(1)
})

test('#874 attribute-name: another framework\'s syntax gets the clarusjs form, with no autofix', () => {
  const source = `<div>
  <button @click="go()" v-on:keydown="k()" :title="t" v-bind:id="i" v-show="ok" v-model="v" bind:value="v" [(ngModel)]="v">x</button>
  <p v-if="ok" *ngIf="ok">y</p>
  <li v-for="x in xs" *ngFor="let x of xs">z</li>
  <my-el :value="1"></my-el>
</div>
`
  const messages = lint(source, file).filter((m) => m.rule === 'attribute-name')
  expect(messages.map((m) => `${m.line}:${m.column} ${m.message}`)).toEqual([
    '2:11 "@click" is Vue syntax: write (click)="…"',
    '2:25 "v-on:keydown" is Vue syntax: write (keydown)="…"',
    '2:44 ":title" is Vue syntax: write [title]="…"',
    '2:55 "v-bind:id" is Vue syntax: write [id]="…"',
    '2:69 "v-show" is Vue syntax: write [hidden]="!(…)"',
    '2:81 "v-model" is Vue syntax: two-way binding is for input, select, textarea and components: on <button>, handle an event such as (input)="…"',
    '2:93 "bind:value" is Svelte syntax: two-way binding is for input, select, textarea and components: on <button>, handle an event such as (input)="…"',
    '2:108 "[(ngModel)]" is Angular syntax: two-way binding is for input, select, textarea and components: on <button>, handle an event such as (input)="…"',
    '3:6 "v-if" is Vue syntax: wrap the element in @if (…) { … }',
    '3:16 "*ngIf" is Angular syntax: wrap the element in @if (…) { … }',
    '4:7 "v-for" is Vue syntax: wrap the element in @for (x of xs; track x.id) { … }',
    '4:23 "*ngFor" is Angular syntax: wrap the element in @for (x of xs; track x.id) { … }',
    '5:10 ":value" is Vue syntax: write [value]="…"',
  ])
  expect(messages.every((m) => !m.fix)).toBe(true)
})

test('#777 attribute-name: <icon> takes [map]', () => {
  expect(lint(`<p><icon [name]="k" [map]="{ a: 'x:y' }" /></p>\n`, file).filter((m) => m.rule === 'attribute-name')).toEqual([])
})

test('#1669 review attribute-name: model hints follow the element; clarusjs bindings that look foreign are left alone', () => {
  const source = `@import field from './field.tscl'
<div>
  <input v-model="a"><input type="checkbox" v-model="b"><select bind:value="c"></select><input type="checkbox" bind:checked="d">
  <input type="file" bind:files="f"><div bind:this="el"></div><field v-model="g" bind:label="h" />
  <my-el (bind:value)="on($event)" [v-model]="x" [(value)]="y"></my-el>
</div>
`
  const messages = lint(source, file).filter((m) => m.rule === 'attribute-name')
  expect(messages.map((m) => m.message)).toEqual([
    '"v-model" is Vue syntax: write [(value)]="…"',
    '"v-model" is Vue syntax: write [(checked)]="…" for a boolean, or [(value)]="…" with a value attribute for a list',
    '"bind:value" is Svelte syntax: write [(value)]="…"',
    '"bind:checked" is Svelte syntax: write [(checked)]="…"',
    '"bind:files" is Svelte syntax: an element binds two ways only with [(value)] or [(checked)]: handle (change)="…" and read $event.target.files',
    '"bind:this" is Svelte syntax: to work with the element itself, give it a [use] behaviour',
    '"v-model" is Vue syntax: write [(name)]="…" with the name of the component\'s model',
    '"bind:label" is Svelte syntax: write [(label)]="…" (if label is the component\'s model)',
  ])
})

test('#850·5: <title template> and template="false" (the site title template, opted in or out) are not unknown attributes', () => {
  const messages = lint('<cl-head><title template>A</title><title template="false">B</title></cl-head><h1 template>x</h1>\n', 'src/pages/x.tscl').map((m) => m.message)
  expect(messages).toEqual(['<h1> has no attribute "template": for your own data, use data-template'])
})

test('unused-input: a defProps<T>() prop never read is reported; its declaration is no use of props as a whole', () => {
  const unused = (src: string) => lint(src, 'a.tscl').filter((m) => m.rule === 'unused-input').map((m) => m.message)
  expect(unused('<script lang="ts">\n  const props = defProps<{ name?: string; spare?: number }>()\n</script>\n<p>{{ props.name }}</p>\n')).toEqual(['prop spare is never used'])
  expect(unused('<script>\n  /** @type {{ name?: string, spare?: number }} */\n  const props = defProps()\n</script>\n<p>{{ props.name }}</p>\n')).toEqual(['prop spare is never used'])
  expect(unused('<script lang="ts">\n  const props = defProps<{ name?: string; spare?: number }>()\n  const all = () => ({ ...props })\n</script>\n<p>{{ all() }}</p>\n')).toEqual([])
})

test('#1792 spread-shadowed: a literal spread key that loses to what is written on its tag, at the key', () => {
  const source = `<div>
  <a TITLE="Docs" [...]="{ title: 'Read', rel: 'external', class: 'x', style: 'color: red' }" class="y">a</a>
  <a [...]="{ 'aria-label': 'x' }" [aria-label]="'y'">b</a>
  <card label="A" [...]="{ label: 'B', Label: 'C' }" />
  <a [...]="attrs" title="t">c</a>
  <a [...]="{ [k]: 1, ...more }" title="t">d</a>
</div>
`
  const src = `@import card from './card.tscl'\n<script lang="ts">\n  const attrs = {}, k = 'title', more = {}\n</script>\n${source}`
  expect(lint(src, file).filter((m) => m.rule === 'spread-shadowed').map((m) => `${m.line}:${m.column} ${m.message}`)).toEqual([
    "6:28 the spread's title loses to TITLE written on this tag: written attributes win, whatever the order. Drop one",
    "7:15 the spread's aria-label loses to aria-label written on this tag: written attributes win, whatever the order. Drop one",
    "8:28 the spread's label loses to label written on this component tag: written props win, whatever the order. Drop one",
  ])
})

test('#884 P4 foreign-store: an island\'s template reading another library\'s store renders once and never updates', () => {
  const island = (imports: string, template: string) => `<script lang="ts">\n${imports}\n  let n = state(0)\n</script>\n<button type="button" (click)="n++">${template}</button>\n`
  const found = (src: string) => lint(src, file).filter((m) => m.rule === 'foreign-store').map((m) => `${m.line}:${m.column} ${m.message}`)
  expect(found(island("  import { counter } from '../stores/counter.ts'", '{{ counter.getState().n }}'))).toEqual([
    "2:12 counter is read in the template with counter.getState(): another library's store renders once and never updates here. Make it a signal: shared(from(counter, { get: () => … })) with from() from clarusjs/interop (/guide/external-stores)",
  ])
  expect(found(island("  import { count } from '@preact/signals'", '{{ count.value }}'))).toHaveLength(1)
  expect(found(island("  import * as store from './store.ts'", '{{ store.get() }}'))).toHaveLength(1)
  // .value from a module that isn't a signals library: an ordinary object
  expect(found(island("  import { config } from './config.ts'", '{{ config.value }}'))).toEqual([])
  // clarusjs's own, a type import, a name a row shadows, and a component that isn't an island
  expect(found(island("  import { cart } from 'clarusjs/runtime'", '{{ cart.get() }}'))).toEqual([])
  expect(found(island("  import type { Store } from './store.ts'", '{{ n }}'))).toEqual([])
  expect(found(island("  import { counter } from './c.ts'", '@for (counter of [1]; track counter) { {{ counter.get() }} }'))).toEqual([])
  expect(found("<script lang=\"ts\">\n  import { counter } from './c.ts'\n</script>\n<p>{{ counter.getState().n }}</p>\n")).toEqual([])
})

test('#884 P4 review: foreign-store reads the code, not its layout, its strings or its later callbacks', () => {
  const island = (imports: string, template: string) => `<script lang="ts">\n${imports}\n  let n = state(0)\n</script>\n<button type="button" (click)="n++">${template}</button>\n`
  const found = (src: string) => lint(src, file).filter((m) => m.rule === 'foreign-store').map((m) => m.message.split(':')[0])
  // two imports on one line
  expect(found(island("  import { from } from 'clarusjs/interop'; import { counter } from './store.ts'", '{{ counter.getState().n }}'))).toEqual(['counter is read in the template with counter.getState()'])
  // a callback that runs as it renders
  expect(found(island("  import { counter } from './store.ts'", "{{ [1].map(() => counter.get()).join('') }}"))).toHaveLength(1)
  // text in a string or a comment; a callback's own parameter; a handler [use] keeps for later
  expect(found(island("  import { counter } from './store.ts'", "{{ 'counter.getState()' }}"))).toEqual([])
  expect(found(island("  import { counter } from './store.ts'", '{{ /* counter.get() */ n }}'))).toEqual([])
  expect(found(island("  import { counter } from './store.ts'\n  const rows = [{ get: () => 1 }]", "{{ rows.map(counter => counter.get()).join(',') }}"))).toEqual([])
  expect(found(island("  import { counter } from './store.ts'", '<span [use]="(el) => { el.onclick = () => counter.getState() }"></span>'))).toEqual([])
})

test('#825 P7 variant-selector: a [data-x=\'v\'] rule checked against the union of the prop the root binds data-x to', () => {
  const badge = (css: string, script = "const { variant = 'neutral' } = defProps<{ variant?: 'neutral' | 'danger' | 'success' }>()") => `<script lang="ts">
  ${script}
</script>
<span class="badge" [data-variant]="variant"><slot /></span>

<style scoped>
${css}
</style>
`
  const at = (src: string) => lint(src, 'src/components/badge.tscl').filter((m) => m.rule === 'variant-selector').map((m) => `${m.line}:${m.column} ${m.message}`)
  // a typo, and success with no rule (neutral is the default: its look is the base one)
  expect(at(badge(":scope[data-variant='danger'] { color: red; }\n:scope[data-variant=\"dangr\"] { color: red; }"))).toEqual([
    "4:21 variant 'success' has no [data-variant='success'] rule in this component's <style scoped>",
    "8:22 [data-variant='dangr'] matches no value of variant ('neutral' | 'danger' | 'success')",
  ])
  expect(at(badge(":scope[data-variant='danger'], :scope[data-variant=success] { color: red; }"))).toEqual([])
  // read as props.variant, an unquoted value
  expect(at(badge(':scope[data-variant=dangr] { color: red; }', "const props = defProps<{ variant?: 'neutral' | 'danger' }>()").replace('"variant"', '"props.variant"'))).toEqual([
    "4:21 variant 'neutral' has no [data-variant='neutral'] rule in this component's <style scoped>",
    "4:21 variant 'danger' has no [data-variant='danger'] rule in this component's <style scoped>",
    "7:21 [data-variant='dangr'] matches no value of variant ('neutral' | 'danger')",
  ])
  // nothing to say: a prop that isn't a union of strings, or no rule for the attribute at all
  expect(at(badge(":scope[data-variant='x'] {}", 'const { variant = \'\' } = defProps<{ variant?: string }>()'))).toEqual([])
  expect(at(badge(':scope { color: red; }'))).toEqual([])
})

test('#2133 browser-global: a browser-only global the server render reaches, outside an if (browser) guard', () => {
  const at = (body: string) => lint(`<script lang="ts">\n  import { effect, browser } from 'clarusjs/runtime'\n  let n = state(0)\n${body}\n</script>\n<button type="button" (click)="n++">{{ n }}</button>\n`, file).filter((m) => m.rule === 'browser-global').map((m) => `${m.line}:${m.column} ${m.code} ${m.severity}`)
  const names = (body: string) => lint(`<script lang="ts">\n  import { effect, browser } from 'clarusjs/runtime'\n  let n = state(0)\n${body}\n</script>\n<button type="button" (click)="n++">{{ n }}</button>\n`, file).filter((m) => m.rule === 'browser-global').map((m) => m.message.split(' ')[0])
  // the issue's island: in effect(), at the top of the script, in derived()
  expect(at("  effect(() => {\n    const stream = new EventSource('/live')\n    return () => stream.close()\n  })")).toEqual(['5:24 CL0099 warning'])
  expect(lint("<script lang=\"ts\">\n  let w = state(window.innerWidth)\n</script>\n<p>{{ w }}</p>\n", file)[0]?.message).toBe(
    "window doesn't exist on the server, and a component's script runs in the server render too (effect() and derived() included): put it under if (browser), with browser from clarusjs/runtime, or in an event handler",
  )
  expect(names("  const dark = derived(() => matchMedia('(prefers-color-scheme: dark)').matches)\n  localStorage.getItem('x'); document.title")).toEqual(['matchMedia', 'localStorage', 'document'])
  // guarded: if (browser), its else of if (!browser), an early return, && and ?:, typeof
  expect(at("  if (browser) { const s = new EventSource('/'); onDispose(() => s.close()) }")).toEqual([])
  expect(at("  if (!browser) {} else document.title = 'x'")).toEqual([])
  expect(at("  if (typeof window !== 'undefined') window.scrollTo(0, 0)")).toEqual([])
  expect(at("  effect(() => {\n    if (!browser) return\n    document.title = String(n)\n  })")).toEqual([])
  expect(at("  const w = browser ? window.innerWidth : 0\n  browser && localStorage.clear()\n  const has = typeof document")).toEqual([])
  expect(at("  if (browser) {} else document.title = 'x'")).toEqual(['4:24 CL0099 warning'])
  // code the server render doesn't run: a function's body (an event handler, onDispose's), a callback it doesn't call
  expect(at("  function go() { location.href = '/' }\n  const close = () => window.close()\n  onDispose(() => cancelAnimationFrame(1))\n  setTimeout(() => alert('x'))")).toEqual([])
  // a name of the script's own, a property, a key, a type
  expect(at("  const history: string[] = []\n  history.push('x')\n  const o = { document: 1, window }\n  o.document\n  let el: Window | undefined")).toEqual(['6:28 CL0099 warning'])
  // navigator and WebSocket exist in Node (22 and later): not reported
  expect(at('  const ua = navigator.userAgent\n  const S = WebSocket')).toEqual([])
  // its level, and a clarusjs-ignore
  expect(lint("<script lang=\"ts\">\n  let w = state(window.innerWidth)\n</script>\n<p>{{ w }}</p>\n", file, { 'browser-global': 'error' })[0]?.severity).toBe('error')
  expect(at('  // {{-- clarusjs-ignore browser-global --}}\n  document.title')).toEqual([])
})

test('#2133 review: browser-global resolves names by scope, reads guard polarity, and skips what the render does not run', () => {
  const at = (body: string) => lint(`<script lang="ts">\n  import { browser } from 'clarusjs/runtime'\n${body}\n</script>\n<p>x</p>\n`, file).filter((m) => m.rule === 'browser-global').map((m) => `${m.line}:${m.column}`)
  // a component's own names, which parsing takes out of the script
  expect(at('  const { location } = defProps<{ location: string }>()\n  console.log(location)')).toEqual([])
  // a parameter, block binding or catch parameter hides the global only inside its scope
  expect(at('  function handler(document: Document) { return document.title }\n  document.title')).toEqual(['4:3'])
  expect(at("  { const window = 1; window }\n  try {} catch (history) { history }\n  window")).toEqual(['5:3'])
  expect(at('  var location = 1\n  location')).toEqual([])
  // a default of a callback the render calls runs too
  expect(at('  const w = derived((value = window.innerWidth) => value)')).toEqual(['3:30'])
  // a test that lets the server through guards nothing
  expect(at("  if (typeof window === 'undefined') document.title")).toEqual(['3:38'])
  expect(at('  let on = false\n  if (!browser || on) document.title\n  on || window.close()')).toEqual(['4:23', '5:9'])
  expect(at("  if (typeof window === 'undefined') {} else document.title\n  if (browser && on) document.title\n  let on = true")).toEqual([])
  // an import's export name; an instance field (runs at new, not at the class)
  expect(at("  import { document as doc } from './safe.js'\n  doc.title")).toEqual([])
  expect(at('  class Widget { title = document.title; static w = window.name }')).toEqual(['3:53'])
})

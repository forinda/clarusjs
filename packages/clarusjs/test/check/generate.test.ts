// #20: templates → virtual TypeScript that tsc checks, with errors mapped back to file.tscl:line:col.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, relative, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { generateTs, toSourceOffset, unknownEventMessage } from '../../src/check/generate.ts'

// Most tests here run the type checker (~1 s alone): past Vitest's 5 s on a Windows runner beside the rest of the suite.
vi.setConfig({ testTimeout: 30_000 })

// tsc from the typescript package itself, run with this Node: no dependency on how .bin links are laid out.
const tsPackage = createRequire(import.meta.url).resolve('typescript/package.json')
const tscBin = JSON.parse(readFileSync(tsPackage, 'utf8')).bin
const tsc = resolve(dirname(tsPackage), typeof tscBin === 'string' ? tscBin : tscBin.tsc)

/** Write sources and their virtual files into a temp project, run tsc, map each error back to its .tscl position. */
function check(files: Record<string, string>): string[] {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-check-'))
  const virtualRoot = resolve(root, '.clarusjs/virtual')
  const generated = new Map<string, ReturnType<typeof generateTs> & { source: string; file: string }>()
  for (const [file, source] of Object.entries(files)) {
    const path = resolve(root, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, source)
    if (!file.endsWith('.tscl')) continue
    const out = generateTs(source, file)
    const vpath = resolve(virtualRoot, `${file}.ts`)
    mkdirSync(dirname(vpath), { recursive: true })
    writeFileSync(vpath, out.code)
    generated.set(vpath, { ...out, source, file })
  }
  writeFileSync(resolve(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, noUnusedLocals: true, noEmit: true, target: 'ES2023', module: 'ESNext', moduleResolution: 'Bundler', lib: ['ES2023', 'DOM'], allowImportingTsExtensions: true, rootDirs: ['.', '.clarusjs/virtual'], skipLibCheck: true },
    include: ['src', '.clarusjs/virtual'],
  }))
  let output = ''
  try {
    output = execFileSync(process.execPath, [tsc, '-p', '.'], { cwd: root, encoding: 'utf8' })
  } catch (e) {
    // tsc exits non-zero when it reports errors; anything without that report is a real failure.
    const stdout = (e as { stdout?: string }).stdout
    if (!stdout) throw e
    output = stdout
  }
  const errors: string[] = []
  for (const line of output.split('\n')) {
    const m = /^(.+?)\((\d+),(\d+)\): error TS\d+: (.*)$/.exec(line.trim())
    if (!m) continue
    const g = generated.get(resolve(root, m[1]!))
    if (!g) { errors.push(`${relative(root, resolve(root, m[1]!)).replace(/\\/g, '/')}:${m[2]}:${m[3]} ${m[4]}`); continue } // posix on Windows too
    const lines = g.code.split('\n')
    const vOffset = lines.slice(0, Number(m[2]) - 1).reduce((n, l) => n + l.length + 1, 0) + Number(m[3]) - 1
    const s = toSourceOffset(g.mappings, vOffset)
    if (s === null) { errors.push(`${g.file}:? (unmapped) ${m[4]}`); continue }
    const before = g.source.slice(0, s)
    errors.push(`${g.file}:${before.split('\n').length}:${s - before.lastIndexOf('\n')} ${m[4]}`)
  }
  return errors
}

const user = { 'src/domain/user.ts': 'export interface User { name: string; admin: boolean }\n' }
const badge = { 'src/components/badge.tscl': '@input label: string\n@input tone: string = "info"\n<span>{{ label }}</span>\n' }

test('inputs become an exported Inputs interface; defaults are optional', () => {
  const { code } = generateTs('@input label: string\n@input tone: string = "info"\n<b>{{ label }}</b>', 'b.tscl')
  expect(code).toContain('export interface Inputs {')
  expect(code).toMatch(/label: string/)
  expect(code).toMatch(/tone\?: string/)
})

test('a correct page type-checks cleanly', () => {
  expect(check({ ...user, ...badge,
    'src/pages/index.tscl': `@import type { User } from '../domain/user'
@import badge from '../components/badge.tscl'
@input user: User | null

@if (user) {<h1>{{ user.name }}</h1><badge [label]="user.name" />} @else {<p>anonymous</p>}
@for (n of [1, 2, 3]; track n) {<i>{{ n.toFixed(1) }} #{{ $index + 1 }}</i>}
`,
  })).toEqual([])
})

test('a misspelled property is reported at its place in the template', () => {
  expect(check({ ...user, 'src/pages/index.tscl': `@import type { User } from '../domain/user'
@input user: User
<h1>{{ user.nmae }}</h1>
` })).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:3:13 Property 'nmae' does not exist/)])
})

test('component props are checked: unknown and missing props', () => {
  const errors = check({ ...badge, 'src/pages/index.tscl': `@import badge from '../components/badge.tscl'
<badge [lable]="'x'" />
<badge />
` })
  expect(errors).toEqual(expect.arrayContaining([
    expect.stringMatching(/^src\/pages\/index\.tscl:2:9 .*'lable'/),
    expect.stringMatching(/^src\/pages\/index\.tscl:3:1 .*'label' is missing/),
  ]))
  expect(errors).toHaveLength(2)
})

test('@if narrows: reading through a possibly-null value is an error outside the block only', () => {
  const errors = check({ ...user, 'src/pages/index.tscl': `@import type { User } from '../domain/user'
@input user: User | null
<p>{{ user.name }}</p>
@if (user) {<p>{{ user.name }}</p>}
` })
  expect(errors).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:3:7 .*possibly 'null'/)])
})

test('island scripts are typed: state() keeps its value type, handlers are checked', () => {
  const errors = check({ 'src/components/c.tscl': `<script>
  let n = state(0)
  const double = derived(() => n * 2)
</script>
<b (click)="n = 'x'">{{ n.toFixed(1) }} {{ double.toFixed(0) }} {{ n.foo }}</b>
` })
  expect(errors).toEqual(expect.arrayContaining([
    expect.stringMatching(/^src\/components\/c\.tscl:5:13 Type 'string' is not assignable to type 'number'/),
    expect.stringMatching(/^src\/components\/c\.tscl:5:70 Property 'foo' does not exist on type 'number'/),
  ]))
  expect(errors).toHaveLength(2)
})

test('@for needs something iterable', () => {
  expect(check({ 'src/pages/index.tscl': '@input n: number\n@for (x of n) {{{ x }}}\n' }))
    .toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:2:12 .*(iterator|iterable)/i)])
})

test('$event is typed by event name, its target is left open', () => {
  expect(check({ 'src/components/f.tscl': `<script>let v = state('')</script>
<input (input)="v = $event.target.value; $event.data?.length"><b (click)="$event.clientX.toFixed()">x</b>{{ v }}
` })).toEqual([])
})

test('#77: imported data is typed', () => {
  expect(check({
    'src/nav.ts': `export const nav = [{ title: 'Intro', href: '/intro' }]\n`,
    'src/pages/index.tscl': `@import { nav } from '../nav'\n@for (item of nav) {<a [href]="item.hrfe">{{ item.title }}</a>}\n`,
  })).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:2:37 Property 'hrfe' does not exist/)])
})

test('review: @for list and track errors map to their own position, not an earlier match', () => {
  // "f" also occurs inside "of"; the error belongs to the list.
  expect(check({ 'src/pages/index.tscl': `@for (x of f) {<b>{{ x }}</b>}\n` })).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:1:12 Cannot find name 'f'/)])
  // "n" also occurs as the item; the error belongs to the track expression.
  expect(check({ 'src/pages/index.tscl': `@for (n of [1]; track n.id) {<b>{{ n }}</b>}\n` })).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:1:25 Property 'id' does not exist/)])
})

test('review: identical script imports each map to their own line', () => {
  const errors = check({ 'src/pages/index.tscl': `<script>\nimport './missing.ts'\nimport './missing.ts'\nlet n = state(0)\n</script>\n<b (click)="n++">{{ n }}</b>\n` })
  const lines = errors.filter((e) => e.includes('missing')).map((e) => e.split(':')[1])
  expect(lines).toEqual(['2', '3'])
})

test("a script's own functions get `: any` on untyped parameters (scripts are JavaScript); callbacks keep their contextual type", () => {
  const source = "<script>\n  import { x } from './x.ts'\n  function add(a, { b }, ...rest) { return a }\n  const one = z => z\n  const two = async (c = 1) => c\n  const list = state([1]).map((v) => v)\n</script>\n<p>{{ add(1, {}) }}</p>\n"
  const { code, mappings } = generateTs(source, 'x.tscl')
  expect(code).toContain('function add(a: any, { b }: any, ...rest: any[]) { return a }')
  expect(code).toContain('const one = (z: any) => z')
  expect(code).toContain('const two = async (c = 1) => c') // a default gives the type
  expect(code).toContain('.map((v) => v)')
  // A callback given to one of the script's own functions has no context type either.
  const own = generateTs("<script>\n  function record(update) { return update(1) }\n  const each = (f) => f\n  record((p) => p)\n  each(function (q) { return q })\n  record.call(null, (r) => r)\n</script>\n<p>{{ record((x) => x) }}</p>\n", 'y.tscl').code
  expect(own).toContain('record((p: any) => p)')
  expect(own).toContain('each(function (q: any) { return q })')
  expect(own).toContain('record.call(null, (r) => r)') // not a direct call: left as is
  // Every exact span is the template's own text (the imports are copied once, at the top), so a mapper can call
  // them verbatim.
  for (const [v, length, s, exact] of mappings) if (exact) expect(code.slice(v, v + length)).toBe(source.slice(s, s + length))
  expect(mappings.filter(([, , , exact]) => exact).some(([v, l]) => code.slice(v, v + l).includes('return a'))).toBe(true)
})

test('[prop] on an HTML element: a boolean attribute takes a boolean, others a primitive (numbers are fine)', () => {
  const errors = check({
    'src/a.tscl': `<script>
  let busy = state(false)
  let n = state(2)
  let user = state({ name: 'a' })
</script>
<button [disabled]="'false'" [hidden]="busy"></button>
<input [readonly]="'yes'" [required]="busy" [tabindex]="n" [value]="n" [checked]="busy">
<a [href]="user" [aria-current]="busy ? 'page' : false" [data-id]="n" [title]="null"></a>
<my-element [anything]="user" [href]="user"></my-element>
<video [srcObject]="'x'" [muted]="'no'"></video>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:6:21 .*'"false"' is not assignable to parameter of type 'boolean \| null \| undefined'/), // [disabled]="'false'": still disabled
    expect.stringMatching(/^src\/a\.tscl:7:20 .*'"yes"' is not assignable to parameter of type 'boolean \| null \| undefined'/), // readonly → readOnly
    expect.stringMatching(/^src\/a\.tscl:8:12 .*'\{ name: string; \}' is not assignable to parameter of type 'string \| number \| boolean \| null \| undefined'/), // an object would be "[object Object]"
    expect.stringMatching(/^src\/a\.tscl:9:39 .*'\{ name: string; \}' is not assignable/), // a custom element's URL attribute stays one; its other names take an object (a property, #831)
    expect.stringMatching(/^src\/a\.tscl:10:21 .*'"x"' is not assignable to parameter of type 'MediaProvider \| null \| undefined'/), // a property: the DOM's type
    expect.stringMatching(/^src\/a\.tscl:10:35 .*'"no"' is not assignable to parameter of type 'boolean \| null \| undefined'/),
  ])
})

test('event handlers keep the narrowing of the @if (and @else) around them; currentTarget is the element; no noise from generated code', () => {
  const errors = check({
    'src/a.tscl': `@input label: string
@input unused: number
<script>
  let picked = state(Math.random() > 1 ? null : { name: 'a' })
  let mode = state(Math.random() > 1 ? 'a' : 'b')
</script>
@if (picked) {
  <button (click)="console.log(picked.name)">x</button>
} @else if (mode === 'a') {
  <button (click)="console.log(picked.name)">y</button>
}
<input (input)="console.log($event.currentTarget.value, label)">
<p (click)="$event.currentTarget.value">z</p>
@if (nope.length) {
  <button (click)="console.log(1)">w</button>
}
`,
  })
  expect(errors).toEqual([
    // In the @else if branch picked is null: still reported there.
    expect.stringMatching(/^src\/a\.tscl:10:32 'picked' is possibly 'null'/),
    expect.stringMatching(/^src\/a\.tscl:13:34 Property 'value' does not exist on type 'EventTarget & HTMLParagraphElement'/),
    // An error in a condition is reported once, where it is written (not again where it's repeated for a handler).
    expect.stringMatching(/^src\/a\.tscl:14:6 Cannot find name 'nope'/),
  ])
})

test('forms: [engine] takes a form, and paths given to the form are the values\' paths', () => {
  const forms = resolve(import.meta.dirname, '../../src/forms/index.ts')
  const errors = check({
    'node_modules/clarusjs/package.json': JSON.stringify({ name: 'clarusjs', exports: { './forms': './forms.ts' } }),
    'node_modules/clarusjs/forms.ts': `export * from ${JSON.stringify(forms)}\n`,
    'src/a.tscl': `<script>
  import { form } from 'clarusjs/forms'
  let order = state({ customer: { email: '' }, lines: [{ item: '' }] })
  const f = form(order)
</script>
<form [engine]="f"><input [(value)]="order.customer.email"><p>{{ f.error('customer.email') }} {{ f.error('lines.0.item') }}</p></form>
<p>{{ f.error('customer.emial') }}</p>
<div [engine]="order"></div>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:7:15 .*'"customer\.emial"' is not assignable to parameter of type '"customer" \| "customer\.email"/),
    expect.stringMatching(/^src\/a\.tscl:8:16 .*is missing the following properties from type 'Form<any>'/),
  ])
})

test('review #233: only the script\'s own top-level functions count; a callback for a parameter with a default keeps its type', () => {
  const nested = generateTs("<script>\n  function outer() { function visit(cb) { cb(1) } return visit }\n  const r = visit((n) => n)\n</script>\n<p>{{ r }}</p>\n", 'a.tscl').code
  expect(nested).toContain('visit((n) => n)') // `visit` here isn't the nested one: no annotation
  const withDefault = generateTs("<script>\n  function record(update = (n = 0) => n, other) { return update(1) }\n  const r = record((n) => n, (m) => m)\n</script>\n<p>{{ r }}</p>\n", 'b.tscl').code
  expect(withDefault).toContain('record((n) => n, (m: any) => m)') // the first is typed by the default; the second isn't
})

test('review #233 (2): enumerated attributes take their strings; an outer @if guard isn\'t replayed onto a loop item of the same name', () => {
  const errors = check({
    'src/a.tscl': `<script>
  let row = state(Math.random() > 1 ? null : { kind: 'ok', name: 'a' })
  let rows = state([{ kind: 'bad' }])
</script>
<img [draggable]="'false'" [spellcheck]="'true'" alt="">
@if (row) {
  @for (row of rows; track $index) {
    <button (click)="console.log(row.name)">x</button>
  }
}
`,
  })
  expect(errors).toEqual([expect.stringMatching(/^src\/a\.tscl:8:38 Property 'name' does not exist/)])
})

test('#249: a @for row\'s implicit names type-check: $count, $first, $last (booleans), $even, $odd', () => {
  expect(check({ 'src/pages/index.tscl': `@for (n of [1, 2, 3]; track n) {<i [class]="$even ? 'e' : 'o'">{{ $index + 1 }}/{{ $count.toFixed(0) }}{{ $first ? '!' : '' }}{{ $last && $odd ? '.' : '' }}</i>}
` })).toEqual([])
  // They're booleans: a number method on one is an error at its place.
  expect(check({ 'src/pages/index.tscl': `@for (n of [1]; track n) {<i>{{ $first.toFixed(0) }}</i>}
` })).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:1:\d+ Property 'toFixed' does not exist on type 'boolean'/)])
})

test('#267: a radio group bound with [(value)] to a union type-checks (each radio writes its own value)', () => {
  expect(check({ 'src/components/plan.tscl': `@model plan: 'free' | 'pro' = 'free'
<input type="radio" value="free" [(value)]="plan"><input type="radio" value="pro" [(value)]="plan">
` })).toEqual([])
  // A radio whose value isn't one of the type's is an error at the binding.
  expect(check({ 'src/components/plan.tscl': `@model plan: 'free' | 'pro' = 'free'
<input type="radio" value="gold" [(value)]="plan">
` })).toEqual([expect.stringMatching(/^src\/components\/plan\.tscl:2:\d+ .*'"gold"'.*'"free" \| "pro"'/)])
})

test('#408 review: [class] takes a readonly string array input', () => {
  expect(check({ 'src/pages/index.tscl': '@input classes: string[] = []\n<p [class]="classes">x</p>\n' })).toEqual([])
})

test('#455: a slot\'s data is checked where the child passes it, and a fill that receives it type-checks', () => {
  const list = '@input rows: { id: number; name: string }[]\n<ul>@for (r of rows; track r.id) {<li><slot name="row" [item]="r" [index]="$index">{{ r.name }}</slot></li>}</ul>\n'
  const page = "@import list from '../components/list.tscl'\n<list [rows]=\"[{ id: 1, name: 'Ada' }]\">@slot('row', { item, index }) {<b>{{ index }} {{ item.name }}</b>}</list>\n"
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page })).toEqual([])
  const wrong = list.replace('[item]="r"', '[item]="nope"')
  expect(check({ 'src/components/list.tscl': wrong })).toEqual(["src/components/list.tscl:2:64 Cannot find name 'nope'."])
  // A fill may use only some of what it receives (noUnusedLocals is on here).
  const some = page.replace('{{ index }} {{ item.name }}', '{{ item.name }}')
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': some })).toEqual([])
})

test('#455 review: any function parameter in a fill (a rest) and any slot data name ([engine]) type-check; #472: a default is checked against the data', () => {
  const list = '@input rows: { id: number; name: string }[]\n<ul>@for (r of rows; track r.id) {<li><slot name="row" [item]="r" [engine]="42">{{ r.name }}</slot></li>}</ul>\n'
  const page = (fill: string) => `@import list from '../components/list.tscl'\n<list [rows]="[]">${fill}</list>\n`
  expect(check({ 'src/components/list.tscl': list })).toEqual([]) // [engine] on a slot is data, not a form
  // The slot always passes its data, so a default never applies: one that doesn't fit the data is reported, on it.
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('row', props = {}) {<b>{{ props.item.name }}</b>}") })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:2:32 Type '\{\}' is missing the following properties/),
  ])
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('row', props) {<b>{{ props.item.name }}{{ props.engine.toFixed() }}</b>}") })).toEqual([])
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('row', ...args) {<b>{{ args.length }}</b>}") })).toEqual([])
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('row', { item } = {}) {<b>{{ item }}</b>}") })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:2:\d+ Type '\{\}' is missing the following properties/),
  ])
}, 30_000) // runs the type checker twice (~1 s alone; over 5 s when the whole suite runs side by side)

test('#472: a fill\'s names are typed by what the child\'s <slot> passes', () => {
  const list = '@input rows: { id: number; name: string }[]\n<ul>@for (r of rows; track r.id) {<li><slot name="row" [item]="r" [index]="$index">{{ r.name }}</slot></li>}</ul>\n<slot [count]="rows.length" />\n'
  const page = (fill: string) => `@import list from '../components/list.tscl'\n<list [rows]="[]">${fill}</list>\n`
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('row', { item, index }) {<b>{{ index.toFixed() }} {{ item.name.toUpperCase() }}</b>}") })).toEqual([])
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('row', { item }) {<b>{{ item.nmae }}</b>}") })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:2:\d+ Property 'nmae' does not exist on type '\{ readonly id: number; readonly name: string; \}'/),
  ])
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('row', { item, idx }) {<b>{{ item.id }}{{ idx }}</b>}") })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:2:\d+ Property 'idx' does not exist on type/),
  ])
  // A name with a default may be one the slot doesn't pass (the docs' { item, note = '' }): any, not an error.
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('row', { item, note = '', index = 0 }) {<b>{{ note.toUpperCase() }}{{ item.id }}{{ index.toFixed() }}</b>}") })).toEqual([])
  // The default slot's data too. A slot the child doesn't have is an error at its name (#862: its render throws).
  expect(check({ 'src/components/list.tscl': list, 'src/pages/index.tscl': page("@slot('default', { count }) {<b>{{ count.toFixed() }}</b>}@slot('other', { x }) {<b>{{ x.y }}</b>}") })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:2:83 Argument of type '"other"' is not assignable to parameter of type '"default" \| "row"'/),
  ])
})

test('#472: a component that renders itself and fills its own slot type-checks (no circular type)', () => {
  const tree = "@input node: { label: string; kids: any[] }\n@import tree from './tree.tscl'\n<li><slot name=\"label\" [text]=\"node.label\">{{ node.label }}</slot><ul>@for (k of node.kids; track $index) {<tree [node]=\"k\">@slot('label', { text }) {<i>{{ text.toUpperCase() }}</i>}</tree>}</ul></li>\n"
  expect(check({ 'src/components/tree.tscl': tree })).toEqual([])
  expect(check({ 'src/components/tree.tscl': tree.replace('text.toUpperCase()', 'text.toFixed()') })).toEqual([
    expect.stringMatching(/Property 'toFixed' does not exist on type 'string'/),
  ])
})

test('#442 events: emit() is typed by @event, and a parent handler gets $event as the value and $info', () => {
  const stepper = `@event change: number
@event close
<script>
  let n = state(0)
  function up(event) { if (emit('change', n + 1, { reason: 'increment', event })) n = n + 1 }
  function bad() { emit('change', 'one') }
  function shut() { emit('close') }
  function nope() { emit('opne', 1) }
</script>
<button (click)="up($event); bad(); shut(); nope()">{{ n }}</button>
`
  expect(check({ 'src/components/stepper.tscl': stepper })).toEqual([
    "src/components/stepper.tscl:6:35 Argument of type 'string' is not assignable to parameter of type 'number'.",
    expect.stringMatching(/^src\/components\/stepper\.tscl:8:26 Argument of type '"opne"' is not assignable/),
  ])
  const fine = stepper.replace("  function bad() { emit('change', 'one') }\n", '').replace("  function nope() { emit('opne', 1) }\n", '').replace(' bad();', '').replace(' nope()', '')
  const page = `@import stepper from '../components/stepper.tscl'
<script>
  let total = state(0)
</script>
<stepper (change)="total = $event.toUpperCase(); if ($info.reason === 'x') $info.cancel()" (close)="total = 0" (chnage)="total = 1" />
<p>{{ total }}</p>
`
  expect(check({ 'src/components/stepper.tscl': fine, 'src/pages/index.tscl': page })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:5:35 Property 'toUpperCase' does not exist on type 'number'/),
    expect.stringMatching(/^src\/pages\/index\.tscl:5:112 Type '"chnage"' is not assignable to type /),
  ])
})

test('#463 attributes on a component: attribute-like names pass (static or bound); other unknown names are still errors', () => {
  const button = '@input label: string\n<button>{{ label }}</button>\n'
  const page = `@import btn from '../components/btn.tscl'
<btn [label]="'Save'" id="save" data-test="x" aria-label="Save it" [aria-controls]="'panel'" role="button" hidden tabindex="0" />
<btn [label]="'Bad'" foo="1" />
`
  expect(check({ 'src/components/btn.tscl': button, 'src/pages/index.tscl': page })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:3:22 .*'foo' does not exist/),
  ])
})


test('b24: a quoted static attribute on a component is located: an unknown name at its name, a wrong type too', () => {
  const card = '@input count: number\n<p>{{ count }}</p>\n'
  const page = `@import card from '../components/card.tscl'
<card count="3" />
<card [count]="1" my-thing="d" />
`
  expect(check({ 'src/components/card.tscl': card, 'src/pages/index.tscl': page })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:2:7 Type 'string' is not assignable to type 'number'/),
    expect.stringMatching(/^src\/pages\/index\.tscl:3:19 .*'"my-thing"' does not exist/),
  ])
})
test('#464 [use]: a function of the element (typed by its tag), or a list of them; anything else is an error', () => {
  const c = `<script>
  const focus = (el) => el.focus()
  const grow = (el) => { el.rows = 4; return () => {} }
</script>
<button [use]="focus">a</button>
<textarea [use]="[focus, grow]"></textarea>
<p [use]="(el) => el.rows">p</p>
<i [use]="42"></i>
`
  expect(check({ 'src/components/c.tscl': c })).toEqual([
    "src/components/c.tscl:7:22 Property 'rows' does not exist on type 'HTMLParagraphElement'.",
    expect.stringMatching(/^src\/components\/c\.tscl:8:11 Argument of type 'number' is not assignable/),
  ])
})

test('#465 context: @context names are typed in the template; provide() type-checks in a script', () => {
  const panel = "@context tabs: { value: string }\n@context theme: { tone: string } = { tone: 'light' }\n<p>{{ tabs.value }} {{ theme.tone }} {{ tabs.nope }}</p>\n"
  expect(check({ 'src/components/panel.tscl': panel })).toEqual([
    expect.stringMatching(/^src\/components\/panel\.tscl:3:46 Property 'nope' does not exist/),
  ])
  const tabs = "@input value: string\n<script>\n  provide('tabs', { value })\n</script>\n<div><slot /></div>\n"
  expect(check({ 'src/components/tabs.tscl': tabs })).toEqual([])
})

test('#465 review: a script\'s own provide is an error in check too, as in the build', () => {
  const own = "<script>\n  function provide(k, v) {}\n  provide('k', 1)\n</script>\n<p />\n"
  // The generator throws the build's located error; the check CLI reports it at its place.
  expect(() => check({ 'src/components/own.tscl': own })).toThrow(/^src\/components\/own\.tscl:2:3 provide is reserved/)
})

test('#465 review: provide passed around (not called) is the build\'s located error in check too', () => {
  const bare = "<script>\n  const register = provide\n  register('tabs', 1)\n</script>\n<p />\n"
  expect(() => check({ 'src/components/bare.tscl': bare })).toThrow(/^src\/components\/bare\.tscl:2:20 provide is called with/)
})

test('#fallthrough: (name) a component doesn\'t declare is the DOM event on what it renders; $event is that event', () => {
  const button = '<button type="button"><slot /></button>\n'
  const page = `@import btn from '../components/btn.tscl'
<script>
  let x = state(0)
</script>
<btn (click)="x = $event.clientX">a</btn>
<btn (keydown)="x = $event.key.length">b</btn>
<btn (click)="x = $event.nope">c</btn>
<btn (clik)="x = 1">d</btn>
<p>{{ x }}</p>
`
  expect(check({ 'src/components/btn.tscl': button, 'src/pages/index.tscl': page })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:7:26 Property 'nope' does not exist on type '(Pointer|Mouse)Event'/),
    expect.stringMatching(/^src\/pages\/index\.tscl:8:6 Type '"clik"' is not assignable to type /),
  ])
})

test('#review: an event that does not bubble is reported (it would never arrive); a typo is reported once', () => {
  const button = '<button type="button"><slot /></button>\n'
  const page = `@import btn from '../components/btn.tscl'
<script>
  let x = state(0)
  function f(v) { x = v }
</script>
<btn (focus)="x = 1">a</btn>
<btn (clik)="f($event.x)">b</btn>
<p>{{ x }}</p>
`
  const errors = check({ 'src/components/btn.tscl': button, 'src/pages/index.tscl': page })
  expect(errors).toHaveLength(2)
  expect(errors[0]).toMatch(/^src\/pages\/index\.tscl:6:6 Type '"focus"' is not assignable/)
  expect(errors[1]).toMatch(/^src\/pages\/index\.tscl:7:6 Type '"clik"' is not assignable/)
})

test('a component whose root is a <fragment> takes no attributes or DOM events: each one on its tag is reported', () => {
  const pair = '@event pick: string\n<fragment><dt><slot /></dt><dd>x</dd></fragment>\n'
  const page = `@import pair from '../components/pair.tscl'
<script>
  let x = state('')
</script>
<dl>
  <pair id="a" (click)="x = 'c'" (pick)="x = $event">d</pair>
  <pair class="b">e</pair>
  <pair (pick)="x = $event">f</pair>
</dl>
<p>{{ x }}</p>
`
  const errors = check({ 'src/components/pair.tscl': pair, 'src/pages/index.tscl': page })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:6:9 .*'id' does not exist in type .*__cl_fragment_root_takes_no_attributes/),
    expect.stringMatching(/^src\/pages\/index\.tscl:6:16 Type '"click"' is not assignable/),
    expect.stringMatching(/^src\/pages\/index\.tscl:7:9 .*'class' does not exist/),
  ])
})

test('#825 P1: class and style forms on a component tag are checked as on an element', () => {
  const card = '<section class="card"><slot /></section>\n'
  const page = `@import card from '../components/card.tscl'
@input on: boolean = false
@input tone: string = 'a'
<div>
  <card class="a {{ tone }}" [class.on]="on" [class]="{ b: on }" [style.color]="tone" [style.--w]="on ? '1px' : null">x</card>
  <card [class.on]="missing">y</card>
  <card [style]="{ color: tone }">z</card>
</div>
`
  expect(check({ 'src/components/card.tscl': card, 'src/pages/index.tscl': page })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:6:\d+ Cannot find name 'missing'/),
  ])
})

test('#825 P5: defAttrs<\'input\'>(): the parent\'s attributes are typed as the input\'s, and the variable spreads onto it', () => {
  const field = `<script lang="ts">
  const attrs = defAttrs<'input'>()
</script>
<div class="field"><input [...]="attrs" /></div>
`
  const page = `@import field from '../components/field.tscl'
<main>
  <field autocomplete="email" maxlength="40" data-test="x" />
  <field [maxlength]="{}" />
  <field nonsense="1" />
</main>
`
  const errors = check({ 'src/components/field.tscl': field, 'src/pages/index.tscl': page })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:4:\d+ .*'\{\}' is not assignable/),
    expect.stringMatching(/^src\/pages\/index\.tscl:5:\d+ .*'nonsense' does not exist/),
  ])
})

test('@extends button: the tag takes every button attribute, typed; others are reported', () => {
  const btn = '@extends button\n@input value: number = 0\n<button type="button">{{ value }}<slot /></button>\n'
  const page = `@import btn from '../components/btn.tscl'
<btn disabled form="f" name="n" formmethod="post" title="t" [value]="1">a</btn>
<btn type="nope">b</btn>
<btn href="/x">c</btn>
<btn [value]="'s'">d</btn>
`
  const errors = check({ 'src/components/btn.tscl': btn, 'src/pages/index.tscl': page })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:3:6 Type '"nope"' is not assignable to type '"button" \| "reset" \| "submit"/),
    expect.stringMatching(/^src\/pages\/index\.tscl:4:6 .*'href' does not exist/),
    expect.stringMatching(/^src\/pages\/index\.tscl:5:7 Type 'string' is not assignable to type 'number'/),
  ])
})

test('#review: check agrees with compile on fragment roots: beside <cl-head>, in an @if branch; class is reported too', () => {
  const head = '<cl-head><title>t</title></cl-head>\n<fragment><b>1</b><i>2</i></fragment>\n'
  const branch = '@input a: boolean = true\n@if (a) { <fragment><b>1</b><i>2</i></fragment> } @else { <p>3</p> }\n'
  const page = `@import head from '../components/head.tscl'
@import branch from '../components/branch.tscl'
<head id="x" />
<branch id="y" />
<head class="c" />
`
  const errors = check({ 'src/components/head.tscl': head, 'src/components/branch.tscl': branch, 'src/pages/index.tscl': page })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:3:7 .*'id' does not exist/),
    expect.stringMatching(/^src\/pages\/index\.tscl:4:9 .*'id' does not exist/),
    expect.stringMatching(/^src\/pages\/index\.tscl:5:7 .*'class' does not exist/),
  ])
})

test('#594 review: a script error that mentions @input doesn\'t make tolerant recovery blank a valid @input', async () => {
  const { generateTolerant } = await import('../../src/check/generate.ts')
  const src = '@input n: number\n<script>\n  let x: number = n\n</script>\n<p>{{ x }}</p>\n'
  const { result, errors } = generateTolerant(src, 'x.tscl')
  expect(errors).toEqual([expect.objectContaining({ message: expect.stringMatching(/^TypeScript syntax in a <script>.*a type annotation/) })])
  expect(result!.code).toMatch(/\bn: number/) // the input is still there
})

test('#830: check reports an @input whose name can\'t be a variable at the name', async () => {
  const { generateTolerant } = await import('../../src/check/generate.ts')
  const src = "@input data-x: string\n<p></p>\n"
  const { errors } = generateTolerant(src, 'x.tscl')
  expect(errors[0]).toEqual({ message: expect.stringMatching(/^"data-x" can't be a variable name: read it as props\['data-x'\]/), offset: src.indexOf('data-x') })
})

test('#830: reserved-word props read as props.x type-check, in the component and where it is used (#1473)', () => {
  expect(check({
    'src/badge.tscl': '<script lang="ts">\n  const props = defProps<{ class: string; default?: string; let?: number }>(() => ({ default: \'d\' }))\n  const n: number = props.let ?? 0\n</script>\n<p [title]="props.class">{{ props.default.toUpperCase() }} {{ n }}</p>\n',
    'src/pages/index.tscl': "@import badge from '../badge.tscl'\n<badge [default]=\"'x'\" [let]=\"1\" />\n",
  })).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:2:1 .*'class' is missing/)])
})

test("#1474: a prop named 'data-x', read as props['data-x'] (with a default), type-checks in the component and where it is used", () => {
  expect(check({
    'src/badge.tscl': "<script lang=\"ts\">\n  const props = defProps<{ 'data-x': string; 'aria-note'?: number }>(() => ({ 'aria-note': 1 }))\n  const n: number = props['aria-note']\n</script>\n<p [title]=\"props['data-x']\">{{ n }}</p>\n",
    'src/pages/index.tscl': "@import badge from '../badge.tscl'\n<badge data-x=\"d\" />\n<badge [aria-note]=\"'s'\" data-x=\"d\" />\n",
  })).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:3:\d+ .*Type 'string' is not assignable to type 'number'/)])
})

test('#1456: a located script error stays one error: recovery blanks the prop, not the rest of its line', async () => {
  const { generateTolerant } = await import('../../src/check/generate.ts')
  const src = "<script lang=\"ts\">\nconst { label } = defProps<{ 'data-x': string; label: string }>()\n</script>\n<p>{{ label }}</p>\n"
  const { result, errors } = generateTolerant(src, 'x.tscl')
  expect(errors).toEqual([{ message: expect.stringMatching(/^"data-x" can't be a variable name: read it as props\['data-x'\]/), offset: src.indexOf("'data-x'") }])
  expect(result!.code).toMatch(/\blabel: string/) // label is still a prop
})

test('#1456: an error in a factory call blanks the name it is about, wherever its statement ends', async () => {
  const { generateTolerant } = await import('../../src/check/generate.ts')
  for (const src of [
    '<script lang="ts">\nconst { label: l } = defProps<{ label: string }>()\nlet n = state(0)\n</script>\n<p>{{ n }}</p>\n',
    '<script lang="ts">\nconst { label: l,\n  size } = defProps<{ label: string; size: number }>()\n</script>\n<p>{{ size }}</p>\n',
  ]) {
    const { result, errors } = generateTolerant(src, 'x.tscl')
    expect(errors).toEqual([{ message: expect.stringMatching(/renaming it \(label: l\) isn't supported/), offset: src.indexOf('label: l') }])
    expect(result).not.toBeNull()
  }
})

test('#1456: an error repeated past the end of the file, where repairs append, is reported once', async () => {
  const { generateTolerant } = await import('../../src/check/generate.ts')
  const { errors } = generateTolerant('<script>\nlet a = (\n', 'x.tscl')
  expect(errors.map((e) => e.message)).toEqual(['unclosed <script>', 'script: Unexpected token'])
})

test('b24: a script syntax error while typing (`let x = {`) is one error; the rest of the script and the template still check', async () => {
  const { generateTolerant } = await import('../../src/check/generate.ts')
  for (const broken of ['let x = {', 'let x = foo(', 'const y = [1,']) {
    const src = `<script>\nlet n = state(0)\n${broken}\nconst b = 2\n</script>\n<p>{{ n + b }}</p>\n</div>\n`
    const { result, errors } = generateTolerant(src, 'x.tscl')
    expect(errors).toEqual([
      { message: 'unexpected closing tag </div>', offset: src.indexOf('</div>') }, // the template's own error still reports
      { message: expect.stringMatching(/^script: /), offset: expect.any(Number) },
    ])
    expect(errors[1]!.offset).toBeLessThan(src.indexOf('</script>'))
    expect(result!.code).toMatch(/const b = 2/) // the statements after the broken one are still checked
  }
  // At the end of the script: still one error, and the template generates.
  const end = '<script>\nlet n = state(0)\nlet x = {\n</script>\n<p>{{ n }}</p>\n'
  const { result, errors } = generateTolerant(end, 'x.tscl')
  expect(errors.map((e) => e.message)).toEqual([expect.stringMatching(/^script: /)])
  expect(result!.code).toContain('n')
})

test('b24 review: a syntax error that starts a new statement leaves the finished statement before it', async () => {
  const { generateTolerant } = await import('../../src/check/generate.ts')
  const src = '<script>\nconst a=1;\n@\nconst b=2\n</script>\n<p>{{ a+b }}</p>\n'
  const { result, errors } = generateTolerant(src, 'x.tscl')
  expect(errors).toEqual([{ message: expect.stringMatching(/^script: /), offset: src.indexOf('@') }])
  expect(result!.code).toMatch(/const a=1;/)
  expect(result!.code).toMatch(/const b=2/)
})

test('b24 review: an unfinished initializer (`const a =` then a new line) goes, the statement after it stays', async () => {
  const { generateTolerant } = await import('../../src/check/generate.ts')
  const src = '<script>\nconst a =\nconst b=2\n</script>\n<p>{{ b }}</p>\n'
  const { result } = generateTolerant(src, 'x.tscl')
  expect(result!.code).not.toMatch(/const a =/)
  expect(result!.code).toMatch(/const b=2/)
})

test('#1475: a parent\'s class="x" on a component with a required class prop: the prop is still reported missing (class goes to the root)', () => {
  expect(check({
    'src/badge.tscl': '<script lang="ts">\n  const props = defProps<{ class: string }>()\n</script>\n<p>{{ props.class }}</p>\n',
    'src/pages/index.tscl': "@import badge from '../badge.tscl'\n<badge class=\"x\" />\n",
  })).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:2:8 .*'undefined' is not assignable to type 'string'/)])
})

test('effect() without an import type-checks, as state() and derived() do; its callback\'s cleanup and its stop are typed', () => {
  expect(check({
    'a.tscl': '<script lang="ts">\n  let n = state(0)\n  function wire(el: HTMLElement): () => void {\n    const stop = effect(() => { el.textContent = String(n); return () => {} })\n    return stop\n  }\n</script>\n<p [use]="wire" (click)="n++">x</p>\n',
  })).toEqual([])
})

test('#832: a handler written as a function is checked as called with $event', () => {
  expect(check({ 'src/components/h.tscl': `<script>
  let n = state(0)
  const inc = (e) => { n = n + e.clientX }
</script>
<b (click)="inc">{{ n }}</b><i (click)="(e) => inc(e)">x</i><u (click)="n">y</u>
` })).toEqual([expect.stringMatching(/^src\/components\/h\.tscl:5:73 Argument of type 'number' is not assignable to parameter of type '\(event: /)])
})

test('#832: an optional member handler (obj?.save) is checked as called with $event; a missing obj is no error', () => {
  expect(check({ 'src/components/o.tscl': `<script lang="ts">
  let n = state(0)
  let obj = state<{ save(e: MouseEvent): void } | undefined>(undefined)
  let num = state<{ n: number } | undefined>(undefined)
</script>
<b (click)="obj?.save">{{ n }}</b><u (click)="num?.n">y</u>
` })).toEqual([expect.stringMatching(/^src\/components\/o\.tscl:6:47 Argument of type 'number \| undefined' is not assignable/)])
})

test('#832: await in a handler type-checks (the handler is async); in a nested function that isn\'t, it\'s still an error', () => {
  expect(check({ 'src/components/a.tscl': `<script>
  let n = state(0)
  const later = (v) => Promise.resolve(v)
</script>
<b (click)="n = await later(1)">{{ n }}</b><i (click)="[1].forEach((x) => { await later(x) })">x</i>
` })).toEqual([expect.stringMatching(/^src\/components\/a\.tscl:5:77 'await' expressions are only allowed/)])
})

test('#832: a handler written as a function that takes no event (() => …, a named one) type-checks; a non-function is still an error', () => {
  expect(check({ 'src/components/z.tscl': `<script lang="ts">
  let count = state(0)
  const increment = () => { count++ }
</script>
<b (click)="increment">{{ count }}</b><i (click)="() => count++">x</i><s (click)="(e) => e.clientX">y</s>
` })).toEqual([])
  expect(check({ 'src/components/z.tscl': `<script lang="ts">
  let n = state(0)
</script>
<u (click)="n">{{ n }}</u>
` })).toEqual([expect.stringMatching(/^src\/components\/z\.tscl:4:13 /)])
})

test('a model binding inside @then that shadows the model, or a list inside a model, type-checks as it runs', () => {
  // A @then (value) shadows the model: its readonly value is no model, so writing inside it is an error.
  expect(check({ 'src/components/t.tscl': `<script lang="ts">
  const { load } = defProps<{ load: Promise<{ readonly street: string }> }>()
  let value = defModel<{ street: string }>()
</script>
<div>@await (load) {<p>…</p>} @then (value) {<input [(value)]="value.street">}</div>
` }).join('\n')).toMatch(/read-only|readonly/)
  // A list inside a model, bound by checkboxes with values: no readonly-array error.
  expect(check({ 'src/components/k.tscl': `<script lang="ts">
  let value = defModel<{ tags: string[] }>()
</script>
<div><input type="checkbox" value="a" [(value)]="value.tags"><input type="checkbox" value="b" [(value)]="value.tags"></div>
` })).toEqual([])
})

test('a two-way binding may write inside a model (value.street, and value[$index].street for a list): the write goes to the parent; inside an input it may not', () => {
  expect(check({
    'src/address-fields.tscl': `<script lang="ts">
  const { label } = defProps<{ label: { text: string } }>()
  let value = defModel<{ street: string; city: string }>()
</script>
<fieldset><legend>{{ label.text }}</legend><input [(value)]="value.street"><input [(value)]="value.city"></fieldset>`,
    'src/address-list.tscl': `<script lang="ts">
  const { names } = defProps<{ names: { text: string }[] }>()
  let value = defModel<{ street: string; main: boolean }[]>()
</script>
<ul>@for (address of value; track $index) {<li>{{ address.street }}<input [(value)]="value[$index].street"><input type="checkbox" [(checked)]="value[$index].main"></li>}
@for (name of names; track $index) {<li>{{ name.text }}</li>}</ul>`,
  })).toEqual([])
  expect(check({
    'src/address-list.tscl': `<script lang="ts">
  const { names } = defProps<{ names: { text: string }[] }>()
</script>
<ul>@for (name of names; track $index) {<li><input [(value)]="names[$index].text"></li>}</ul>`,
  }).join('\n')).toMatch(/read-only|readonly/)
  expect(check({
    'src/address-fields.tscl': `<script lang="ts">
  const { label } = defProps<{ label: { text: string } }>()
</script>
<input [(value)]="label.text">`,
  }).join('\n')).toMatch(/read-only|readonly/)
})

test('#1826: a model\'s field bound two ways on a component\'s tag may be written, as on an input; an input\'s still may not', () => {
  const nameField = `<script lang="ts">
  let value = defModel<string>(() => '')
</script>
<input aria-label="Name" [(value)]="value" />`
  expect(check({
    'src/name-field.tscl': nameField,
    'src/address-fields.tscl': `<script lang="ts">
  import NameField from './name-field.tscl'
  let value = defModel<{ street: string; city: string; tags: { text: string }[] }>()
</script>
<div><input aria-label="Street" [(value)]="value.street" /><NameField [(value)]="value.city" />
@for (tag of value.tags; track $index) {<p>{{ tag.text }}</p><NameField [(value)]="value.tags[$index].text" />}</div>`,
  })).toEqual([])
  expect(check({
    'src/name-field.tscl': nameField,
    'src/address-fields.tscl': `<script lang="ts">
  import NameField from './name-field.tscl'
  const { label } = defProps<{ label: { text: string } }>()
</script>
<NameField [(value)]="label.text" />`,
  }).join('\n')).toMatch(/read-only|readonly/)
})

test('#831: ARIA values are typed (bound and written), role tokens too; a wide string or number is accepted', () => {
  const errors = check({
    'src/a.tscl': `<script>
  let open = state(Math.random() > 1)
  let n = state(2)
  let mode = state(String(n))
</script>
<div [aria-hidden]="open" [aria-current]="open ? 'page' : false" [aria-live]="open" [aria-expanded]="'maybe'"></div>
<div [aria-level]="n" [aria-sort]="mode" [aria-valuenow]="'two'" [aria-label]="open ? 'x' : undefined" [role]="mode"></div>
<div role="buton" aria-hidden="yes" aria-live="polite" aria-pressed="mixed"></div>
<div role="button menuitem" aria-describedby="a b" aria-modal></div><b role="doc-note"></b>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:6:79 .*'boolean' is not assignable/), // [aria-live]="open": true would be "true"
    expect.stringMatching(/^src\/a\.tscl:6:102 .*'"maybe"' is not assignable/),
    expect.stringMatching(/^src\/a\.tscl:7:59 .*'"two"' is not assignable/),
    expect.stringMatching(/^src\/a\.tscl:8:12 .*'"buton"' is not assignable to parameter of type 'false \| __cl_Role/),
    expect.stringMatching(/^src\/a\.tscl:8:32 .*'"yes"' is not assignable/),
    expect.stringMatching(/^src\/a\.tscl:9:52 .*'""' is not assignable/), // a bare aria-modal is "": ARIA's default, false
  ])
})

test('#831: [style.x] names a CSS property (either case, vendor prefixed) or a --custom-property', () => {
  const errors = check({
    'src/a.tscl': `<script>
  let h = state(1)
</script>
<p [style.color]="'red'" [style.background-color]="'red'" [style.fontSize]="'1px'" [style.--hue]="h" [style.-webkit-line-clamp]="h"></p>
<p [style.colr]="'red'" [style.font-sise]="'1px'"></p>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:5:11 .*'"colr"' is not assignable to parameter of type '"a CSS property, or a --custom-property"'/),
    expect.stringMatching(/^src\/a\.tscl:5:32 .*'"font-sise"' is not assignable/),
  ])
})

test('#831: {{ }} in an attribute value takes text: an object or a boolean is reported (a boolean is fine in class and aria-*)', () => {
  const errors = check({
    'src/a.tscl': `<script>
  let on = state(false)
  let user = state({ name: 'a' })
</script>
<p title="a {{ user }}" data-on="{{ on }}" class="c {{ on && 'on' }}" aria-expanded="{{ on }}" id="x-{{ user.name }}-{{ 1 }}"></p>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:5:16 .*'\{ name: string; \}' is not assignable to parameter of type 'string \| number \| null \| undefined'/),
    expect.stringMatching(/^src\/a\.tscl:5:37 .*'(false|boolean)' is not assignable/),
  ])
})

// #884: shared() writes the store and renders its initial value on the server: a state() or from() store, not a derived().
test('#884: shared() takes a store (state() or from()); a derived() is an error that says what to pass', () => {
  const runtime = resolve(import.meta.dirname, '../../src/runtime/signals.ts')
  const interop = resolve(import.meta.dirname, '../../src/runtime/interop.ts')
  const errors = check({
    'node_modules/clarusjs/package.json': JSON.stringify({ name: 'clarusjs', exports: { './runtime': './runtime.ts', './interop': './interop.ts' } }),
    'node_modules/clarusjs/runtime.ts': `export * from ${JSON.stringify(runtime)}\n`,
    'node_modules/clarusjs/interop.ts': `export * from ${JSON.stringify(interop)}\n`,
    'src/stores.ts': `import { state, derived } from 'clarusjs/runtime'
import { from } from 'clarusjs/interop'
export const todos = state<string[]>([])
export const count = derived(() => todos.get().length)
let n = 0
export const ext = from({ subscribe: () => () => {} }, { get: () => n, set: (v: number) => { n = v }, initial: 0 })
`,
    'src/a.tscl': `<script lang="ts">
  import { todos, count, ext } from './stores.ts'
  let items = shared(todos)
  let x = shared(ext)
  let c = shared(count)
</script>
<p>{{ items.length }} {{ x.toFixed() }} {{ c }}</p>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:5:18 .*is not assignable to parameter of type '"a state\(\) or from\(\) store, not a derived\(\)"'/),
  ])
})

// #1129: a script may import state(), derived(), shared() and effect() from 'clarusjs/runtime' itself; they keep the
// meaning they have without the import (a plain variable, not a signal object).
test('#1129: a script importing state, derived, shared and effect from clarusjs/runtime type-checks as without it', () => {
  const runtime = resolve(import.meta.dirname, '../../src/runtime/signals.ts')
  const errors = check({
    'node_modules/clarusjs/package.json': JSON.stringify({ name: 'clarusjs', exports: { './runtime': './runtime.ts' } }),
    'node_modules/clarusjs/runtime.ts': `export * from ${JSON.stringify(runtime)}\n`,
    'src/stores.ts': `import { state } from 'clarusjs/runtime'\nexport const store = state(5)\n`,
    'src/a.tscl': `<script lang="ts">
  import { state, derived, shared, effect } from 'clarusjs/runtime'
  import { store } from './stores.ts'
  let n = state(0)
  let s = shared(store)
  const twice = derived(() => n * 2)
  effect(() => { n = twice })
</script>
<button (click)="n++; s++">{{ n.toFixed() }} {{ twice.toFixed() }} {{ s.toFixed() }}</button>
`,
  })
  expect(errors).toEqual([])
})

// #1131: a script's own state, derived or shared is the compiler's error at the binding; check's virtual code doesn't
// declare the runtime's beside it, so TypeScript adds no second error about two declarations.
test('#1131: a script binding state, derived or shared itself gets no TypeScript error about two declarations', () => {
  const errors = check({
    'src/stores.ts': `export const state = (x: number) => x\nexport const derived = (x: number) => x\nexport const shared = (x: number) => x\n`,
    'src/a.tscl': `<script lang="ts">
  import { state, derived } from './stores.ts'
  import { shared as shared } from './stores.ts'
  const n: number = state(1) + derived(2) + shared(3)
</script>
<p>{{ n }}</p>
`,
  })
  expect(errors).toEqual([])
})

// #842: @for renders @empty for a missing list, as for an empty one: check takes an optional or nullable list.
test('#842: @for takes a list that may be null or undefined; a non-iterable is still an error', () => {
  const errors = check({
    'src/a.tscl': `<script lang="ts">
  type Row = { id: number; name: string }
  const { maybe, gone } = defProps<{ maybe?: Row[]; gone?: Set<Row> | null }>()
  let n = state(1)
</script>
<ul>@for (r of maybe; track r.id) {<li>{{ r.name }}</li>} @empty {<li>none</li>}</ul>
<ul>@for (r of gone; track r.id) {<li>{{ r.name.toUpperCase() }}</li>}</ul>
<ul>@for (r of n; track r) {<li>{{ r }}</li>}</ul>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:8:16 Argument of type 'number' is not assignable to parameter of type 'Iterable<unknown>'/),
  ])
})

// A shared() store must have get(): the compiled reads call it. A store without one is the error that says what to pass.
test('#884: shared() of a store without get() is an error, not a never value', () => {
  const errors = check({
    'src/a.tscl': `<script lang="ts">
  let x = shared({ initial: 0, set(_v: number) {} })
  let y = shared({ initial: 0, get: () => 1, set(_v: number) {} })
</script>
<p>{{ x }} {{ y.toFixed() }}</p>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:2:18 .*is not assignable to parameter of type '"a state\(\) or from\(\) store, not a derived\(\)"'/),
  ])
})

// #842: a list that is only ever null or undefined renders @empty; it type-checks as an empty list. any stays any.
test('#842: @for over null, undefined or any type-checks', () => {
  const errors = check({
    'src/a.tscl': `<script lang="ts">
  const loose: any = [1]
</script>
<ul>@for (r of null; track r) {<li>{{ r }}</li>} @empty {<li>none</li>}</ul>
<ul>@for (r of undefined; track r) {<li>{{ r }}</li>} @empty {<li>none</li>}</ul>
<ul>@for (r of loose; track r) {<li>{{ r.anything }}</li>}</ul>
`,
  })
  expect(errors).toEqual([])
})

// #1129: a comment between an imported state() and its comma: the specifier is blanked with its comma all the same.
test('#1129: a runtime import with a comment before a comma type-checks', () => {
  const runtime = resolve(import.meta.dirname, '../../src/runtime/signals.ts')
  const errors = check({
    'node_modules/clarusjs/package.json': JSON.stringify({ name: 'clarusjs', exports: { './runtime': './runtime.ts' } }),
    'node_modules/clarusjs/runtime.ts': `export * from ${JSON.stringify(runtime)}\n`,
    'src/a.tscl': `<script lang="ts">
  import { state /* c */, derived // d
    , effect } from 'clarusjs/runtime'
  let n = state(0)
  const twice = derived(() => n * 2)
  effect(() => { n = twice })
</script>
<button (click)="n++">{{ n.toFixed() }}</button>
`,
  })
  expect(errors).toEqual([])
})

// The comma is found by a scan, not a regex: a long run of slashes or comments with no comma after is quick.
test('#1129: a runtime import with a long comment run and no comma type-checks quickly', () => {
  const runtime = resolve(import.meta.dirname, '../../src/runtime/signals.ts')
  const started = Date.now()
  const errors = check({
    'node_modules/clarusjs/package.json': JSON.stringify({ name: 'clarusjs', exports: { './runtime': './runtime.ts' } }),
    'node_modules/clarusjs/runtime.ts': `export * from ${JSON.stringify(runtime)}\n`,
    'src/a.tscl': `<script lang="ts">
  import { effect, state ${'/'.repeat(50_000)}
    ${'/**/'.repeat(12_500)} } from 'clarusjs/runtime'
  let n = state(0)
  effect(() => { n = 1 })
</script>
<button (click)="n++">{{ n.toFixed() }}</button>
`,
  })
  expect(errors).toEqual([])
  expect(Date.now() - started).toBeLessThan(10_000)
})

// #883 S5: a store's signal put in a hole shows its fields as JSON ({{ }} shows objects so), not its value: check says
// to read it, or to bind it with shared(). A Map (its get takes a key) and a store used through shared() are fine.
test('#883 S5: a signal in a {{ }} hole is an error that says how to show its value', () => {
  const runtime = resolve(import.meta.dirname, '../../src/runtime/signals.ts')
  const errors = check({
    'node_modules/clarusjs/package.json': JSON.stringify({ name: 'clarusjs', exports: { './runtime': './runtime.ts' } }),
    'node_modules/clarusjs/runtime.ts': `export * from ${JSON.stringify(runtime)}\n`,
    'src/stores.ts': `import { state, derived } from 'clarusjs/runtime'\nexport const todos = state<string[]>([])\nexport const count = derived(() => todos.get().length)\n`,
    'src/a.tscl': `<script lang="ts">
  import { todos, count } from './stores.ts'
  let items = shared(todos)
  const seen = new Map([['a', 1]])
</script>
<p>{{ todos }} {{ count }}</p>
<p>{{ items }} {{ todos.get() }} {{ count.get() }} {{ seen }}</p>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:6:7 .*is not assignable to parameter of type '"a signal: show its value with \.get\(\), or bind it in the script with shared\(\)"'/),
    // a derived value has no set(): shared() doesn't take it, so .get() is the only advice (#1303 review)
    expect.stringMatching(/^src\/a\.tscl:6:19 .*is not assignable to parameter of type '"a read-only signal: show its value with \.get\(\)"'/),
  ])
})

test('directives ending with a semicolon type-check as without it', () => {
  const errors = check({
    'src/user.ts': 'export interface User { name: string }\n',
    'src/card.tscl': "@input title: string = '';\n<p>{{ title }}</p>\n",
    'src/a.tscl': `@import card from './card.tscl';
@import type { User } from './user.ts';
@input user: User = { name: 'a' };
@input count: number;
@model value: string = '';
@type Size = 'sm' | 'lg';
@input size: Size = 'sm';
<div><card [title]="user.name + count + value + size" /></div>
`,
  })
  expect(errors).toEqual([])
})

test('#1505: a user type guard narrows the @else branch and a ternary\'s false side; an error there is still reported', () => {
  const component = (template: string) => `<script lang="ts">
  type Item = { href: string }
  type Group = { items: readonly Item[] }
  const { entries } = defProps<{ entries: (Item | Group)[] }>()
  function isGroup(x: Item | Group): x is Group { return 'items' in x }
  function present<T>(x: T | null): x is T { return x !== null }
  function go(href: string) { return href }
</script>
${template}
`
  expect(check({ 'src/components/nav.tscl': component(`<ul>@for (entry of entries; track $index) {
  @if (isGroup(entry)) { <li>{{ entry.items.length }}</li> } @else { <li>{{ entry.href }}</li> }
  <li>{{ isGroup(entry) ? entry.items.length : entry.href }}</li>
  <li [title]="isGroup(entry) ? 'g' : entry.href">x</li>
  @if (!isGroup(entry)) { <li (click)="go(entry.href)">{{ entry.href }}</li> } @else { <li (click)="go(String(entry.items.length))">x</li> }
  @if (present(entry)) { <li>{{ isGroup(entry) ? 1 : entry.href.length }}</li> }
}</ul>`) })).toEqual([])
  expect(check({ 'src/components/nav.tscl': component(`<ul>@for (entry of entries; track $index) {
  @if (isGroup(entry)) { <li>{{ entry.items.length }}</li> } @else { <li>{{ entry.nope }}</li> }
  @if (present(entry)) { <li (click)="go('')">x</li> }
}</ul>`) })).toEqual([expect.stringMatching(/^src\/components\/nav\.tscl:10:83 Property 'nope' does not exist on type '{ readonly href: string; }'/)])
})

test('b24 (#1505): a method type guard (nav.isGroup(entry)) narrows the false side too; a method with a this parameter still type-checks', () => {
  const component = (template: string) => `<script lang="ts">
  type Item = { href: string }
  type Group = { items: readonly Item[] }
  const { entries } = defProps<{ entries: (Item | Group)[] }>()
  import { nav } from '../nav.ts'
  const util = { isGroup: (x: Item | Group): x is Group => 'items' in x }
</script>
${template}
`
  // a method with a this parameter can't be written in a script; it can in a module the script imports
  const navTs = `type Item = { href: string }
type Group = { items: readonly Item[] }
class Nav {
  base = '/'
  isGroup(this: Nav, x: Item | Group): x is Group { return 'items' in x }
  has(this: Nav, x: Item | Group): boolean { return this.base !== '' && !!x }
}
export const nav = new Nav()
`
  expect(check({ 'src/nav.ts': navTs, 'src/components/nav.tscl': component(`<ul>@for (entry of entries; track $index) {
  @if (nav.isGroup(entry)) { <li>{{ entry.items.length }}</li> } @else { <li>{{ entry.href }}</li> }
  <li>{{ util.isGroup(entry) ? entry.items.length : entry.href }}</li>
  @if (nav.has(entry) && !nav.isGroup(entry)) { <li>{{ entry.href }}</li> }
}</ul>`) })).toEqual([])
  expect(check({ 'src/nav.ts': navTs, 'src/components/nav.tscl': component(`<ul>@for (entry of entries; track $index) {
  @if (nav.isGroup(entry)) { <li>x</li> } @else { <li>{{ entry.nope }}</li> }
  <li>{{ util.isGroup(entry) ? 1 : 0 }}</li>
}</ul>`) })).toEqual([expect.stringMatching(/^src\/components\/nav\.tscl:9:64 Property 'nope' does not exist on type '{ readonly href: string; }'/)])
})

test('b24 review (#1505): a guard inside a guarded callee ((isA(x) ? a : b).has(x)) is wrapped once each, as valid TypeScript', () => {
  expect(check({ 'src/components/nav.tscl': `<script lang="ts">
  type Item = { href: string }
  type Group = { items: readonly Item[] }
  const props = defProps<{ entry: Item | Group }>()
  function isGroup(x: Item | Group): x is Group { return 'items' in x }
  const seen = new Set<Item | Group>()
  const done = new Set<Item | Group>()
  const other = (isGroup(props.entry) ? seen : done).has(props.entry) ? 1 : 0
</script>
<p>{{ other }}</p>
@if ((isGroup(props.entry) ? seen : done).has(props.entry)) { <p>{{ (isGroup(props.entry) ? seen : done).has(props.entry) ? 'a' : 'b' }}</p> }
<button (click)="(isGroup(props.entry) ? seen : done).has(props.entry) && seen.clear()">x</button>
` })).toEqual([])
})

test('b24 review (#1505): a `this is T` method guard called with a flag (box.isReady(true)) still narrows its receiver', () => {
  expect(check({ 'src/components/box.tscl': `<script lang="ts">
  interface Box { value?: string; isReady(force?: boolean): this is Box & { value: string } }
  const box = { value: 'x', isReady: () => true } as Box
  const shout = box.isReady(true) ? box.value.toUpperCase() : ''
  function text(): string { if (box.isReady(true)) return box.value.toUpperCase(); return '' }
</script>
<p>{{ shout }} {{ text() }}</p>
@if (box.isReady(true)) { <p>{{ box.value.toUpperCase() }}</p> }
<button (click)="box.isReady(false) && box.value.toUpperCase()">x</button>
` })).toEqual([])
})

test('#1567: a `this is T` method guard called with a name (shape.isCircle(force)) narrows its receiver on both sides', () => {
  const component = (template: string) => `<script lang="ts">
  import { shape, box } from '../shapes.ts'
  const { force } = defProps<{ force: boolean }>()
  const area = shape.isCircle(force) ? shape.r : shape.side
  function text(): string { if (!box.isReady(force)) return ''; return box.value.toUpperCase() }
</script>
${template}
`
  const shapes = `interface Circle { kind: 'c'; r: number; isCircle(flag: boolean): this is Circle }
interface Square { kind: 's'; side: number; isCircle(flag: boolean): this is Circle }
interface Box { value?: string; isReady(force?: boolean): this is Box & { value: string } }
export declare const shape: Circle | Square
export declare const box: Box
`
  expect(check({ 'src/shapes.ts': shapes, 'src/components/shape-view.tscl': component(`<p>{{ area }} {{ text() }}</p>
@if (shape.isCircle(force)) { <p>{{ shape.r }}</p> } @else { <p>{{ shape.side }}</p> }
<p>{{ !shape.isCircle(force) ? shape.side : shape.r }}</p>
<button (click)="box.isReady(force) && box.value.toUpperCase()">x</button>`) })).toEqual([])
  // still an error where the guard doesn't hold
  expect(check({ 'src/shapes.ts': shapes, 'src/components/shape-view.tscl': component(`<p>{{ area }} {{ text() }}</p>
@if (shape.isCircle(force)) { <p>{{ shape.side }}</p> }`) })).toEqual([expect.stringMatching(/^src\/components\/shape-view\.tscl:8:43 Property 'side' does not exist on type 'Circle'/)])
})

test('#1567: an overloaded method that declares `this` keeps its overloads when tested (ops.f(value))', () => {
  const ops = `class Ops {
  base = 1
  f(this: Ops, x: string): boolean
  f(this: Ops, x: number): boolean
  f(this: Ops, x: string | number): boolean { return !!x && this.base > 0 }
}
export const ops = new Ops()
`
  const component = (template: string) => `<script lang="ts">
  import { ops } from '../ops.ts'
  const { value, count } = defProps<{ value: string; count: number }>()
  // tested (an if): the call as written; a value (const x = ops.f(value) || …) goes through __cl_guard, last overload only
  let any = false
  if (ops.f(value) || ops.f(count)) any = true
</script>
<p>{{ any }}</p>
${template}
`
  expect(check({ 'src/ops.ts': ops, 'src/components/ops-view.tscl': component(`@if (ops.f(value)) { <p>s</p> } @else if (!ops.f(count)) { <p>n</p> }`) })).toEqual([])
  expect(check({ 'src/ops.ts': ops, 'src/components/ops-view.tscl': component(`@if (ops.f(any)) { <p>b</p> }`) })).toEqual([expect.stringMatching(/^src\/components\/ops-view\.tscl:9:12 No overload matches this call/)])
})

test('b24 (#1505): a type guard in <script> code narrows a readonly input on its false side', () => {
  expect(check({ 'src/components/nav.tscl': `<script lang="ts">
  type Item = { href: string }
  type Group = { items: readonly Item[] }
  const props = defProps<{ entry: Item | Group }>()
  function isGroup(x: Item | Group): x is Group { return 'items' in x }
  function href(): string {
    if (isGroup(props.entry)) return String(props.entry.items.length)
    else return props.entry.href
  }
  const other = isGroup(props.entry) ? props.entry.items.length : props.entry.href
</script>
<p>{{ href() }} {{ other }}</p>
` })).toEqual([])
})

test('#1557 review: a component whose script only makes ids reads a private context key without an island error', () => {
  const runtime = resolve(import.meta.dirname, '../../src/runtime/index.ts')
  const keys = {
    'node_modules/clarusjs/package.json': JSON.stringify({ name: 'clarusjs', exports: { './runtime': './runtime.ts' } }),
    'node_modules/clarusjs/runtime.ts': `export * from ${JSON.stringify(runtime)}\n`,
    'src/keys.ts': "import { contextKey } from 'clarusjs/runtime'\nexport const session = contextKey<string>('session')\n",
  }
  const idOnly = "<script lang=\"ts\">\n  import { useId } from 'clarusjs/runtime'\n  import { session } from '../keys.ts'\n  const s = defContext(session, () => 'none')\n  const id = useId()\n</script>\n<p [id]=\"id\">{{ s }}</p>\n"
  expect(check({ ...keys, 'src/components/who.tscl': idOnly })).toEqual([])
  const island = idOnly.replace('const id = useId()', 'const id = useId()\n  let n = state(0)').replace('{{ s }}', '{{ s }} {{ n }}')
  expect(check({ ...keys, 'src/components/who.tscl': island }).join('\n')).toMatch(/public/)
})

test('#1567: a method call whose value is used (?? or || in a value) keeps its type', () => {
  const store = "<script lang=\"ts\">\n  const store = { get(k: string): string | null { return k ? null : 'x' } }\n  const KEY = 'k'\n  const v: unknown = JSON.parse(store.get(KEY) ?? '{}')\n  const w: string = store.get(KEY) || 'none'\n</script>\n<p>{{ String(v) }} {{ w }} {{ (store.get(KEY) || 'x').length }} {{ (store.get(KEY) ?? 'y').length }}</p>\n"
  expect(check({ 'src/components/store.tscl': store })).toEqual([])
})

test('#1567: a handler statement `a && o.f(x)` tests only `a`: a call on the right keeps its value (a Promise)', () => {
  const save = "<script lang=\"ts\">\n  const saver = { run(id: string): Promise<void> { return Promise.resolve() } }\n  let id = state<string | null>(null)\n</script>\n<button (click)=\"id && saver.run(id)\">save</button>\n"
  expect(check({ 'src/components/save.tscl': save })).toEqual([])
})

// #1590 review: TypeScript prints an event name with a quote in it escaped ("say\"hi"); the message shows it decoded.
test('unknownEventMessage reads escaped event names', () => {
  const ts = `Type '"nope"' is not assignable to type '"close" | "say\\"hi" | "it's" | "back\\\\slash"'.`
  expect(unknownEventMessage({ name: 'nope', owner: '<x-a>' } as never, ts)).toBe('"nope" is not an event of <x-a>: back\\slash, close, it\'s, say"hi')
})

// #1590 review: the union is read name by name, so a name holding "'. Did you mean" doesn't end it early.
test('unknownEventMessage reads a name holding the suggestion text', () => {
  const ts = `Type '"nope"' is not assignable to type '"x'. Did you mean z" | "close"'. Did you mean '"close"'?`
  expect(unknownEventMessage({ name: 'nope', owner: '<x-a>' } as never, ts)).toBe('"nope" is not an event of <x-a>: close, x\'. Did you mean z')
})

// #830·P9: an element spread's keys are attribute names of that element, checked as written one by one: a misspelt
// name, a DOM property name (className), a handler (onclick) or a wrong value is reported. data-*/aria-* pass.
test('#830 P9: an element spread is checked: unknown attribute names and values a single attribute would refuse', () => {
  const errors = check({
    'src/a.tscl': `<script lang="ts">
  const rest: Record<string, string> = {}
</script>
<a [...]="{ href: '/x', 'data-id': '1', 'aria-label': 'x', class: ['a'], style: { color: 'red' }, tabindex: 0 }"></a>
<a [...]="{ hreff: '/x' }"></a>
<input [...]="{ disabled: 'nope' }" />
<p [...]="rest"></p>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:5:13 .*'hreff'/),
    expect.stringMatching(/^src\/a\.tscl:6:17 .*'string' is not assignable to type 'boolean/),
  ])
})

// #1711 review: an attribute without a reflected DOM property (itemprop, itemscope, itemtype) is one a spread may set;
// a style list from props (readonly, as props are) passes as [style] does
test('#1711 review: an element spread takes attributes without DOM properties and readonly style lists', () => {
  const errors = check({
    'src/a.tscl': `<script lang="ts">
  const { styles } = defProps<{ styles: { color: string }[] }>()
</script>
<p [...]="{ itemprop: 'name', itemscope: true, itemtype: 'https://schema.org/Person' }"></p>
<p [...]="{ style: styles }"></p>
<p [...]="{ itempropp: 'x' }"></p>
<p [...]="{ draggable: 'true', spellcheck: 'false', translate: 'no' }"></p>
<button [...]="{ disabled: 'yes' }"></button>
`,
  })
  // enumerated attributes take their keywords as text, as [draggable] does; a boolean one (disabled) still doesn't
  expect(errors).toEqual([expect.stringMatching(/^src\/a\.tscl:6:13 .*'itempropp'/), expect.stringMatching(/^src\/a\.tscl:8:18 .*'string' is not assignable to type 'boolean/)])
})

// #1012: a number or range field writes numbers (or '' while empty): bound to state typed only as string, it's reported
test('#1012: [(value)] on a number or range field takes state that holds a number', () => {
  const errors = check({
    'src/a.tscl': `<script lang="ts">
  let qty = state(1)
  let maybe = state<number | ''>('')
  let text = state('')
</script>
<input type="number" [(value)]="qty" /><input type="range" [(value)]="maybe" />
<input type="number" [(value)]="text" />
<input [(value)]="text" />
`,
  })
  expect(errors).toEqual([expect.stringMatching(/^src\/a\.tscl:7:33 .*'number' is not assignable to type 'string'/)])
})

// #1715: a type the script declares and passes to defProps<T>() (or defEvents<T>(), defModel<T>()) is used: check keeps
// the call's type argument where it is, so noUnusedLocals (and the editor's "declared but never used") doesn't flag it
test('#1715: a type passed to defProps<T>() in the script is not unused', () => {
  expect(check({
    'src/components/task.tscl': `<script lang="ts">
  type TaskItemProps = { title: string; completed: boolean }
  interface TaskEvents { toggle: boolean }
  const props = defProps<TaskItemProps>()
  const emit = defEvents<TaskEvents>()
</script>

<div><span>{{ props.title }}</span><button (click)="emit('toggle', !props.completed)">toggle</button></div>
`,
  })).toEqual([])
})

test('#1737: a root named like an Object property (constructor) gets the plain event map, not a function source', () => {
  const out = generateTs('<constructor>x</constructor>\n', 'c.tscl')
  expect(out.code).toContain('export type DomEventMap = __cl_MapOf<"constructor">')
  expect(out.code).not.toContain('[native code]')
})

test('#1765: a component imported in the script is typed as an @imported one', () => {
  const page = (attrs: string) => `<script lang="ts">\nimport badge from '../components/badge.tscl'\n</script>\n<badge ${attrs}/>\n`
  expect(check({ ...badge, 'src/pages/index.tscl': page(`[label]="'x'" `) })).toEqual([])
  const errors = check({ ...badge, 'src/pages/index.tscl': page(`[lable]="'x'" `) })
  expect(errors).toEqual([expect.stringMatching(/^src\/pages\/index\.tscl:4:9 .*'lable'/)])
})

test('#1758: form() messages keys are the values\' paths, the validity flags, schema and step', () => {
  const forms = resolve(import.meta.dirname, '../../src/forms/index.ts')
  const errors = check({
    'node_modules/clarusjs/package.json': JSON.stringify({ name: 'clarusjs', exports: { './forms': './forms.ts' } }),
    'node_modules/clarusjs/forms.ts': `export * from ${JSON.stringify(forms)}\n`,
    'src/a.tscl': `<script lang="ts">
  import { form } from 'clarusjs/forms'
  let order = state({ customer: { email: '' }, lines: [{ item: '' }] })
  const f = form(order, { messages: { 'customer.email': 'a', 'lines.0.item': 'b', valueMissing: 'c', schema: 'd', step: 'e', submit: 'f', 'customer.emial': 'x', valueMising: 'y' } })
  let free: any = state({})
  const g = form(free, { messages: { anything: 'ok' } })
</script>
<form [engine]="f"><input [(value)]="order.customer.email"></form>
<form [engine]="g"></form>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:4:139 Object literal may only specify known properties, and ''customer\.emial'' does not exist/),
    expect.stringMatching(/^src\/a\.tscl:4:162 .*'valueMising'/),
  ])
})

test('$slots is typed: a boolean for each of the component\'s slots, a slot it lacks is an error', () => {
  expect(check({ 'src/components/card.tscl': `<div>@if ($slots.head) {<header><slot name="head" /></header>}<slot />{{ $slots.default ? 'y' : 'n' }}</div>\n` })).toEqual([])
  expect(check({ 'src/components/card.tscl': `<div>@if ($slots.foot) {<slot name="head" />}</div>\n` }))
    .toEqual([expect.stringMatching(/^src\/components\/card\.tscl:1:18 Property 'foot' does not exist/)])
})

test('#833·8: defModel()\'s get and set are checked against the model\'s type, at their place', () => {
  const stepper = (opts: string) => ({ 'src/stepper.tscl': `<script lang="ts">
  let count = defModel<number>(() => 0, ${opts})
</script>
<button (click)="count = count + 1">{{ count }}</button>
` })
  expect(check(stepper('{ get: (v) => Math.max(0, v), set(v) { return Math.round(v) } }'))).toEqual([])
  const wrong = check(stepper("{ set: (v) => String(v) }")).join('\n')
  expect(wrong).toMatch(/src\/stepper\.tscl:2:43 Type '\(v: number\) => string' is not assignable to type '\(v: number\) => number'/)
  expect(check(stepper('{ get: (v) => v.toUpperCase() }')).join('\n')).toMatch(/src\/stepper\.tscl:2:\d+ .*toUpperCase/)
  // a get that takes only part of a union is an error: get and set are checked as properties, not bivariant methods (#1788 review)
  const shape = check({ 'src/shape.tscl': `<script lang="ts">
  type Shape = { kind: 'a'; a: number } | { kind: 'b'; b: number }
  let s = defModel<Shape>(() => ({ kind: 'a', a: 1 }), { get(v: { kind: 'a'; a: number }) { return v } })
</script>
<button (click)="s = { kind: 'b', b: 2 }">{{ s.kind }}</button>
` }).join('\n')
  expect(shape).toMatch(/src\/shape\.tscl:3:\d+ .*not assignable/)
  // no fallback: defModel(undefined, { get, set }) (#1788 review)
  expect(check({ 'src/req.tscl': `<script lang="ts">
  let count = defModel<number>(undefined, { get: (v) => Math.max(0, v) })
</script>
<button (click)="count = count + 1">{{ count }}</button>
` })).toEqual([])
})

// #830·P2: a component spread's keys are checked as written one by one: a key the component doesn't take (not an
// input, not an attribute it passes to its root) is reported in an object literal. A value passes, as on an element.
test('#830 P2: a component spread is checked: keys the component does not take are reported', () => {
  const errors = check({
    ...badge,
    'src/a.tscl': `@import badge from './components/badge.tscl'
<script lang="ts">
  const rest: Record<string, unknown> = {}
  const typed = { label: 'a', colour: 'red' }
</script>
<badge [...]="{ label: 'a', tone: 'b', id: 'x', 'data-id': '1', 'aria-label': 'x' }" />
<badge [...]="{ label: 'a', tittle: 1 }" />
<badge [...]="typed" />
<badge label="a" [...]="rest" />
`,
  })
  // a typed value with more fields (a record passed whole) passes, as on an element
  expect(errors).toEqual([expect.stringMatching(/^src\/a\.tscl:7:29 .*tittle is not an input of <badge>/)])
})

// #1875 review: a numeric key is the input of that name ({ 42: x } as { '42': x }), and a computed key typed as string
// (which gives the literal an index signature) leaves the literal's other keys checked
test('#1875 review: a spread literal\'s numeric keys name inputs, and a computed key leaves its other keys checked', () => {
  const errors = check({
    'src/components/num-x.tscl': `<script lang="ts">\n  const props = defProps<{ '42'?: string | null; label: string }>()\n</script>\n<b>{{ props.label }}</b>\n`,
    'src/a.tscl': `@import num-x from './components/num-x.tscl'
<script lang="ts">
  const key: string = 'data-x'
</script>
<num-x [...]="{ 42: null, label: 'a' }" />
<num-x [...]="{ '42': null, label: 'a' }" />
<num-x [...]="{ [key]: 1, label: 'a', tittle: 1 }" />
`,
  })
  expect(errors).toEqual([expect.stringMatching(/^src\/a\.tscl:7:\d+ .*tittle is not an input of <num-x>/)])
})

test('defAttrs<T>() with an element interface, an imported alias and extra members: the parent\'s side and the component\'s are typed by T', () => {
  const types = 'export type Field = HTMLInputElement & { subs: number; tone?: \'plain\' | \'accent\' }\nexport type Bad = HTMLDivElement & { onPick: () => void }\n'
  const field = `<script lang="ts">
  import type { Field } from './types.ts'
  const { label = '' } = defProps<{ label?: string }>()
  const attrs = defAttrs<Field>()
</script>
<div class="field"><b>{{ label }} {{ attrs.subs.toFixed(0) }} {{ attrs.nope }}</b><input [...]="attrs" /></div>
`
  const box = `<script lang="ts">
  const attrs = defAttrs<HTMLDivElement>()
</script>
<section><div [...]="attrs"></div></section>
`
  const bad = `<script lang="ts">
  import type { Bad } from './types.ts'
  const attrs = defAttrs<Bad>()
</script>
<section><div [...]="attrs"></div></section>
`
  const page = `@import field from '../components/field.tscl'
@import box from '../components/box.tscl'
@import bad from '../components/bad.tscl'
<main>
  <field label="L" placeholder="p" maxlength="4" [subs]="3" tone="accent" data-x="1" />
  <field [subs]="'x'" />
  <field placeholder="p" />
  <box title="t" data-x="1" hidden />
  <box [subs]="1" />
  <bad [onPick]="() => {}" />
</main>
`
  const errors = check({ 'src/components/types.ts': types, 'src/components/field.tscl': field, 'src/components/box.tscl': box, 'src/components/bad.tscl': bad, 'src/pages/index.tscl': page })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/components\/field\.tscl:6:\d+ .*'nope' does not exist/),
    expect.stringMatching(/^src\/pages\/index\.tscl:6:\d+ .*'string' is not assignable to type 'number'/),
    expect.stringMatching(/^src\/pages\/index\.tscl:7:\d+ .*'subs' is missing/),
    expect.stringMatching(/^src\/pages\/index\.tscl:9:\d+ .*'subs' does not exist/),
    expect.stringMatching(/^src\/pages\/index\.tscl:10:\d+ .*not assignable to type 'never'/),
  ])
})

test('@attrs T without a script: typed as defAttrs<T>() is, and $attrs only where it\'s declared', () => {
  const types = 'export type Field = HTMLInputElement & { subs: number }\n'
  const field = `@import type { Field } from './types.ts'\n@input label: string = ''\n@attrs Field\n<div><b>{{ label }} {{ $attrs.subs.toFixed(0) }} {{ $attrs.nope }}</b><input [...]="$attrs" /></div>\n`
  const plain = '<div [...]="$attrs"></div>\n'
  const page = `@import field from '../components/field.tscl'\n<main>\n  <field label="L" placeholder="p" [subs]="3" />\n  <field [subs]="'x'" />\n</main>\n`
  const errors = check({ 'src/components/types.ts': types, 'src/components/field.tscl': field, 'src/components/plain.tscl': plain, 'src/pages/index.tscl': page })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/components\/field\.tscl:4:\d+ .*'nope' does not exist/),
    expect.stringMatching(/^src\/components\/plain\.tscl:1:\d+ .*'\$attrs'/),
    expect.stringMatching(/^src\/pages\/index\.tscl:4:\d+ .*'string' is not assignable to type 'number'/),
  ])
})

test('defAttrs<T>() review cases (#1886): structural matches, style objects, aliased tags, own members over the usual ones, untyped, located types, shadowing, render()', () => {
  const comp = (body: string, tpl = '<div><input [...]="attrs" /></div>') => `<script lang="ts">\n${body}\n</script>\n${tpl}\n`
  const files = {
    // HTMLDivElement & { value } is structurally an HTMLDataElement too: value stays, as an attribute
    'src/components/a.tscl': comp(`  const attrs = defAttrs<HTMLDivElement & { value: string }>()\n  __cl_x(attrs.value ?? '')\n  function __cl_x(v: string) { return v }`),
    'src/components/b.tscl': comp(`  const attrs = defAttrs<{ style?: { color: string } }>()`),
    'src/components/c.tscl': comp(`  type Tag = 'input'\n  const attrs = defAttrs<Tag>()`),
    'src/components/d.tscl': comp(`  const attrs = defAttrs<{ id: number }>()\n  const n: number = attrs.id\n  __cl_y(n)\n  function __cl_y(v: number) { return v }`),
    'src/components/e.tscl': comp(`  const attrs = defAttrs()`),
    'src/components/f.tscl': comp(`  const attrs = defAttrs<Missing>()`),
    'src/components/g.tscl': comp(`  const attrs = defAttrs<{ title?: string }>()\n  const rows = [{ disabled: 'false' }]`, '<div>@for (attrs of rows; track $index) { <input [...]="attrs" /> }<p [...]="attrs"></p></div>'),
    'src/components/h.tscl': comp(`  const attrs = defAttrs<{ subs: number }>()`),
    'src/pages/index.tscl': [
      "@import a from '../components/a.tscl'", "@import b from '../components/b.tscl'", "@import c from '../components/c.tscl'",
      "@import d from '../components/d.tscl'", "@import e from '../components/e.tscl'", "@import h from '../components/h.tscl'",
      '<main>', '  <a value="v" />', `  <b [style]="{ color: 'red' }" />`, '  <c placeholder="hint" />', '  <d [id]="3" />',
      '  <e title="t" anything="x" />', '  <h />', '</main>', '',
    ].join('\n'),
    'src/use.ts': "import { render } from './components/h.tscl'\nexport const html = render()\n",
  }
  expect(check(files)).toEqual([
    expect.stringMatching(/^src\/components\/f\.tscl:2:\d+ .*Cannot find name 'Missing'/),
    expect.stringMatching(/^src\/components\/g\.tscl:5:\d+ .*disabled/),
    expect.stringMatching(/^src\/pages\/index\.tscl:13:\d+ .*'subs' is missing/),
    expect.stringMatching(/^src\/use\.ts:2:\d+ /),
  ])
})

test('defAttrs<T>() review cases, second round (#1886): index signatures beside props, script values, function styles, camel-case properties, slot parameters', () => {
  const comp = (body: string, tpl = '<div><input [...]="attrs" /></div>') => `<script lang="ts">\n${body}\n</script>\n${tpl}\n`
  const files = {
    'src/components/a.tscl': comp(`  const { count } = defProps<{ count: number }>()\n  const attrs = defAttrs<Record<string, string>>()\n  __cl_n(count)\n  function __cl_n(v: number) { return v }`),
    'src/components/b.tscl': comp(`  const config = { sub: '' }\n  const attrs = defAttrs<typeof config>()\n  const s: string = attrs.sub\n  __cl_s(s)\n  function __cl_s(v: string) { return v }`),
    'src/components/c.tscl': comp(`  const attrs = defAttrs<{ style?: () => string }>()`),
    'src/components/d.tscl': comp(`  const attrs = defAttrs<HTMLVideoElement>()`, '<video [...]="attrs"></video>'),
    'src/components/e.tscl': `@import box from './box.tscl'\n<script lang="ts">\n  const attrs = defAttrs<{ title?: string }>()\n</script>\n<box>@slot('row', attrs) { <input [...]="attrs" /> }</box>\n`,
    'src/components/box.tscl': `@input x: string = 'false'\n<ul><slot name="row" [disabled]="x" /></ul>\n`,
    'src/pages/index.tscl': [
      "@import a from '../components/a.tscl'", "@import b from '../components/b.tscl'", "@import c from '../components/c.tscl'", "@import d from '../components/d.tscl'",
      '<main>', '  <a [count]="3" title="hint" />', '  <b sub="x" anything="y" />', `  <c [style]="() => 'color:red'" />`, '  <d playsinline crossorigin="anonymous" />', '</main>', '',
    ].join('\n'),
  }
  const errors = check(files)
  expect(errors).toEqual([
    expect.stringMatching(/^src\/components\/e\.tscl:5:\d+ /),
    expect.stringMatching(/^src\/pages\/index\.tscl:8:\d+ /),
  ])
})

test('defAttrs<T>() with a type imported by default or inline is checked on the parent, as with import type { T } (#1886 review)', () => {
  const types = 'type Field = { subs: number }\nexport default Field\nexport type { Field }\n'
  const comp = (imp: string) => `<script lang="ts">\n  ${imp}\n  const attrs = defAttrs<Field>()\n</script>\n<div [...]="attrs"></div>\n`
  const errors = check({
    'src/components/types.ts': types,
    'src/components/a.tscl': comp("import type Field from './types.ts'"),
    'src/components/b.tscl': comp("import { type Field } from './types.ts'"),
    'src/pages/index.tscl': "@import a from '../components/a.tscl'\n@import b from '../components/b.tscl'\n<main>\n  <a [subs]=\"'bad'\" />\n  <b />\n</main>\n",
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:4:\d+ .*'string' is not assignable to type 'number'/),
    expect.stringMatching(/^src\/pages\/index\.tscl:5:\d+ .*'subs' is missing/),
  ])
})

test('defAttrs<T>() with a script type after a comment on its line stays in the script (#1886 review)', () => {
  const comp = `<script lang="ts">\n  const config = { tone: 'calm' }\n  /* doc */ type Field = typeof config\n  const attrs = defAttrs<Field>()\n</script>\n<div [...]="attrs"></div>\n`
  expect(check({ 'src/components/f.tscl': comp, 'src/pages/index.tscl': "@import f from '../components/f.tscl'\n<f tone=\"x\" />\n" })).toEqual([])
})

test("#1917: a default that doesn't match its type is a type error at the default", () => {
  const errors = check({
    'src/a.tscl': `<script lang="ts">\n  const { a = 1 } = defProps<{ a?: string }>()\n</script>\n<p>{{ a }}</p>\n`,
    'src/b.tscl': `<script lang="ts">\n  const p = defProps<{ a?: string }>(() => ({ a: 1 }))\n</script>\n<p>{{ p.a }}</p>\n`,
    'src/c.tscl': `@input a: string = 1\n<p>{{ a }}</p>\n`,
    'src/d.tscl': `<script lang="ts">\n  let on = defModel<boolean>(() => 'x')\n</script>\n<p>{{ on }}</p>\n`,
    'src/e.tscl': `@model on: boolean = 'x'\n<p>{{ on }}</p>\n`,
    'src/f.tscl': `<script lang="ts">\n  const p = defProps<{ class?: string }>(() => ({ class: 1 }))\n</script>\n<p>{{ p.class }}</p>\n`,
    'src/ok.tscl': `<script lang="ts">\n  const { a = 'x', b = a, n = 2 } = defProps<{ a?: string; b?: string; n?: number | null }>()\n</script>\n<p>{{ a }}{{ b }}{{ n }}</p>\n`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:2:15 .*'number' is not assignable to parameter of type 'string'/),
    expect.stringMatching(/^src\/b\.tscl:2:50 .*'number' is not assignable to parameter of type 'string'/),
    expect.stringMatching(/^src\/c\.tscl:1:20 .*'number' is not assignable to parameter of type 'string'/),
    expect.stringMatching(/^src\/d\.tscl:2:36 .*'"x"' is not assignable to parameter of type 'boolean \| undefined'/),
    expect.stringMatching(/^src\/e\.tscl:1:22 .*'"x"' is not assignable to parameter of type 'boolean \| undefined'/),
    expect.stringMatching(/^src\/f\.tscl:2:58 .*'number' is not assignable to parameter of type 'string'/),
  ])
})

test('#1918: @input name?: Type is optional without a default, typed T | undefined inside, as defProps<{ name?: T }>() is', () => {
  const badge = '@input count?: number\n<b>{{ count?.toFixed(0) ?? "none" }}</b>\n'
  expect(check({ 'src/components/badge.tscl': badge, 'src/pages/index.tscl': "@import badge from '../components/badge.tscl'\n<badge />\n<badge [count]=\"2\" />\n" })).toEqual([])
  expect(check({ 'src/components/badge.tscl': badge, 'src/pages/index.tscl': "@import badge from '../components/badge.tscl'\n<badge [count]=\"'2'\" />\n" })).toEqual([
    expect.stringMatching(/^src\/pages\/index\.tscl:2:\d+ Type 'string' is not assignable to type 'number'/),
  ])
  // inside, it may be undefined
  expect(check({ 'src/components/badge.tscl': '@input count?: number\n<b>{{ count.toFixed(0) }}</b>\n' })).toEqual([
    expect.stringMatching(/'count' is possibly 'undefined'/),
  ])
})

// #2225: a Promise in a hole shows as {} (its JSON): check says to await it first
test('#2225: a Promise in a {{ }} hole is an error that says to await it', () => {
  const errors = check({
    'src/a.tscl': `<script lang="ts">
  const later = Promise.resolve('x')
  const h = async () => 'y'
</script>
<p>{{ later }} {{ h() }} {{ 'fine' }}</p>
`,
  })
  expect(errors).toEqual([
    expect.stringMatching(/^src\/a\.tscl:5:7 .*"a Promise: await it first \(in load\(\), or with @await\)"/),
    expect.stringMatching(/^src\/a\.tscl:5:19 .*"a Promise: await it first \(in load\(\), or with @await\)"/),
  ])
})

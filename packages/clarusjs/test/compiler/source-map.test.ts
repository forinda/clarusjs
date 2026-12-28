// #884 P2: compile() returns a source map for the script: each of its lines in the compiled module maps to its line in
// the .tscl, so stack traces and DevTools point at the component's own line, not the compiled module's.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

// Decodes a v3 map's mappings into [generated line, generated column, source line, source column] (all 0-based).
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
// A segment with one field (#884: where a template expression's mapping ends) is [line, column, -1, -1] with `ends`.
function decode(mappings: string, ends = false): number[][] {
  const out: number[][] = []
  let src = 0, srcCol = 0, sourceIndex = 0
  mappings.split(';').forEach((line, gen) => {
    let col = 0
    for (const seg of line.split(',').filter(Boolean)) {
      const values: number[] = []
      let shift = 0, value = 0
      for (const ch of seg) {
        const digit = B64.indexOf(ch)
        value += (digit & 31) << shift
        if (digit & 32) shift += 5
        else { values.push(value & 1 ? -(value >> 1) : value >> 1); shift = value = 0 }
      }
      col += values[0]!
      if (values.length === 1) { if (ends) out.push([gen, col, -1, -1]); continue }
      sourceIndex += values[1]!
      src += values[2]!
      srcCol += values[3]!
      out.push([gen, col, src, srcCol])
    }
  })
  return out
}

const source = `{{-- counter --}}
@input start: number = 0

<script>
  let count = state(start)
  const double = derived(() => count * 2)
  function add() {
    count++
  }
</script>

<button (click)="add()">Clicked {{ count }} times (double: {{ double }})</button>
`
const lineOf = (text: string, needle: string) => text.split('\n').findIndex((l) => l.includes(needle))

for (const target of ['server', 'client'] as const) {
  test(`#884 P2: a ${target} module maps its script lines to the .tscl`, () => {
    const out = compile(source, { file: '/app/src/components/counter.tscl', target, clientUrl: '/counter.js' })
    expect(out.map).toBeDefined()
    const map = out.map!
    expect(map.version).toBe(3)
    expect(map.sources).toEqual(['/app/src/components/counter.tscl'])
    expect(map.sourcesContent).toEqual([source.replace('{{-- counter --}}', ' '.repeat(17))]) // its comment blanked
    const segments = decode(map.mappings)
    for (const needle of ['function add()', 'count.set(count.get() + 1)', 'count++', 'const double']) {
      const gen = lineOf(out.code, needle)
      if (gen < 0) continue // count++ on the server, count.set(...) in the browser
      const at = segments.find((s) => s[0] === gen)
      expect(at, needle).toBeDefined()
      const want = needle.startsWith('count') ? lineOf(source, 'count++') : lineOf(source, needle)
      expect(at![2], needle).toBe(want)
      // the column the statement starts at, in both
      expect(at![1]).toBe(out.code.split('\n')[gen]!.search(/\S/))
      expect(at![3]).toBe(source.split('\n')[want]!.search(/\S/))
    }
    // lines the compiler wrote (the props, the template) map to nothing: no line is sent to the wrong place
    expect(segments.find((s) => s[0] === lineOf(out.code, '__cl_class ='))).toBeUndefined()
  })
}

test('#884 P2: a component with no script has no map', () => {
  expect(compile('<p>Hi</p>', { file: 'a.tscl', target: 'server' }).map).toBeUndefined()
})

test('#884 P2: a script starting on the <script> tag\'s line maps there, at its column', () => {
  const src = '<script>let n = state(1)\nfunction bump() { n++ }</script>\n<button (click)="bump()">{{ n }}</button>\n'
  const out = compile(src, { file: 'b.tscl', target: 'client' })
  const segments = decode(out.map!.mappings)
  const first = segments.find((s) => s[0] === lineOf(out.code, 'const n = state('))!
  expect([first[2], first[3]]).toEqual([0, '<script>'.length])
  expect(segments.find((s) => s[0] === lineOf(out.code, 'function bump()'))![2]).toBe(1)
})

// #1873 review: a rewrite that moves a line keeps the line count (a call joined onto one line, a reseed added after):
// each line maps only to the source line it came from, else to nothing
test('#1873 review: a line the rewrite moved maps to its own line or to nothing, never to its neighbour', () => {
  const src = '<script>\nlet n = state(\n0)\nn++\nfunction boom() { throw new Error(\'boom\') }\n</script>\n<button (click)="boom()">{{ n }}</button>\n'
  const out = compile(src, { file: 'm.tscl', target: 'client' })
  const segments = decode(out.map!.mappings)
  const source = src.split('\n')
  for (const [gen, , line] of segments) {
    const emitted = out.code.split('\n')[gen]!.trim(), from = source[line]!.trim()
    if (emitted.startsWith('__cl_')) continue // the template's wiring: its expressions map to the template (#884)
    // the same declaration or statement: the name it starts with
    const key = (l: string) => /^(?:(?:let|const|var|function)\s+)?([\w$]+)/.exec(l)?.[1]
    expect(key(emitted), `${emitted} ← ${from}`).toBe(key(from))
  }
  const boom = segments.find((s) => s[0] === lineOf(out.code, 'function boom'))
  expect(boom?.[2]).toBe(lineOf(src, 'function boom'))
})

test('#1873 review: a statement after an import on the same line maps to its own column', () => {
  const src = "<script>\nimport { x } from './x.ts'; let n = state(x)\n</script>\n<button (click)=\"n++\">{{ n }}</button>\n"
  const out = compile(src, { file: 'i.tscl', target: 'client' })
  const at = decode(out.map!.mappings).find((s) => s[0] === lineOf(out.code, 'const n = state('))!
  expect(at[3]).toBe(src.split('\n')[1]!.indexOf('let n'))
})

test('#1873 review: an island page with layouts keeps its script map', () => {
  const src = '<script>\n  let n = state(0)\n  function add() { n++ }\n</script>\n<button (click)="add()">{{ n }}</button>\n'
  const out = compile(src, { file: 'src/pages/p.tscl', target: 'server', clientUrl: '/p.js', layouts: ['./l.tscl'] })
  const at = decode(out.map!.mappings).find((s) => s[0] === lineOf(out.code, 'function add()'))
  expect(at?.[2]).toBe(lineOf(src, 'function add()'))
})

// #1873 review: template comments never reach the output, and the map's copy of the source is output too (a browser
// map that keeps it): they're blanked there, lines and columns kept
test('#1873 review: the source in the map has its {{-- --}} comments blanked', () => {
  const src = '{{-- secret: the admin URL --}}\n<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n'
  const map = compile(src, { file: 'c.tscl', target: 'client' }).map!
  expect(map.sourcesContent[0]).not.toContain('secret')
  expect(map.sourcesContent[0]!.length).toBe(src.length)
  expect(map.sourcesContent[0]!.split('\n').length).toBe(src.split('\n').length)
})

// #1873 review: only what the parser reads as a comment is blanked; the same text in a script or verbatim is kept
test('#1873 review: {{-- --}} inside a script or a verbatim element is kept in the map\'s source', () => {
  const src = "<script>\n  const text = '{{--kept--}}'\n  let n = state(0)\n</script>\n<div>{{-- gone --}}<pre verbatim>{{-- shown --}}</pre><button (click)=\"n++\">{{ text }} {{ n }}</button></div>\n"
  const shown = compile(src, { file: 'k.tscl', target: 'client' }).map!.sourcesContent[0]!
  expect(shown).toContain("'{{--kept--}}'")
  expect(shown).toContain('{{-- shown --}}')
  expect(shown).not.toContain('gone')
})

// #884: template expressions map too: a {{ }} hole, an (event) handler and a [prop] binding, in both modules, each to
// where it's written; the generated code around them maps to nothing.
const lookup = (mappings: string, line: number, col: number) => {
  const segs = decode(mappings, true).filter((s) => s[0] === line && s[1] <= col)
  const last = segs.at(-1)
  return last && last[2] >= 0 ? [last[2], last[3]] : undefined
}
const where = (code: string, text: string, nth = 0) => {
  let at = -1
  for (let i = 0; i <= nth; i++) at = code.indexOf(text, at + 1)
  expect(at, text).toBeGreaterThanOrEqual(0)
  const before = code.slice(0, at).split('\n')
  return [before.length - 1, before.at(-1)!.length] as const
}
const pos = (src: string, text: string) => { const at = src.indexOf(text); const before = src.slice(0, at).split('\n'); return [before.length - 1, before.at(-1)!.length] }
const tpl = '<script>\n  let n = state(0)\n  const label = (x) => `n=${x}`\n</script>\n\n<div>\n  <p [title]="label(n)">{{ label(n) }}</p>\n  <button (click)="n++">add</button>\n</div>\n'

test('#884: a {{ }} hole maps to where it is written, in the server module and the client one', () => {
  for (const target of ['server', 'client'] as const) {
    const out = compile(tpl, { file: 't.tscl', target, clientUrl: '/t.js' })
    expect(out.code, 'no markers left').not.toMatch(/__cl_(at|end)\b/)
    // the server's second label(n) is the hole (its first, the [title]); the client's first label(n.get()) is
    const [line, col] = target === 'server' ? where(out.code, 'label(n)', 1) : where(out.code, 'label(n.get())')
    expect(lookup(out.map!.mappings, line, col), target).toEqual(pos(tpl, '{{ label(n) }}'))
  }
})

test('#884: an (event) handler and a reactive [attribute] map to their attributes in the client module', () => {
  const out = compile(tpl, { file: 't.tscl', target: 'client' })
  const [hl, hc] = where(out.code, 'n.set(')
  expect(lookup(out.map!.mappings, hl, hc)).toEqual(pos(tpl, '(click)'))
  const [al, ac] = where(out.code, 'label(n.get())', 1)
  expect(lookup(out.map!.mappings, al, ac)).toEqual(pos(tpl, '[title]'))
})

test('#884: the code after a hole on the same line maps to nothing, not to the hole', () => {
  const out = compile(tpl, { file: 't.tscl', target: 'server', clientUrl: '/t.js' })
  const [line, col] = where(out.code, '"</p>')
  expect(lookup(out.map!.mappings, line, col)).toBeUndefined()
})

test('#884: a component without a script maps its holes, and its output is what it was without the map', () => {
  const src = '<p>{{ props.name.toUpperCase() }}</p>\n'
  const out = compile(src, { file: 's.tscl', target: 'server' })
  const [line, col] = where(out.code, 'props.name')
  expect(lookup(out.map!.mappings, line, col)).toEqual([0, 3])
})

test('#884: an attribute bound on the server maps to where it is written', () => {
  const out = compile(tpl, { file: 't.tscl', target: 'server', clientUrl: '/t.js' })
  const [line, col] = where(out.code, 'label(n)')
  expect(lookup(out.map!.mappings, line, col)).toEqual(pos(tpl, '[title]'))
})

// Security review (#884): a map's copy of the source goes where its module goes. A browser module's (a fill's, #1263)
// must not carry the page's <script server> block, which never leaves the server; the server module's may.
test('#884: a fill\'s browser map leaves out the page\'s <script server> block; the server module\'s keeps it', () => {
  const src = "@import pick-list from './pick-list.tscl'\n<script server>\n  const secret = process.env.API_KEY\n</script>\n<pick-list>\n  @slot('option', { option }) {<b>{{ option * 2 }}</b>}\n</pick-list>\n"
  const fill = compile(src, { file: 'page.tscl', target: 'server', renderImports: true, fill: 0 }).map!.sourcesContent[0]!
  expect(fill).not.toContain('API_KEY')
  expect(fill).not.toContain('<script server>')
  expect(fill.length).toBe(src.length) // positions kept
  expect(fill).toContain('{{ option * 2 }}')
  expect(compile(src, { file: 'page.tscl', target: 'server' }).map?.sourcesContent[0] ?? src).toContain('API_KEY')
})

// #1874 review: the markers are the compiler's own (a nonce no source can know): text shaped like one, written in the
// template or in an expression's string, is kept as written.
test('#1874 review: marker-shaped text in the template or in a string is kept', async () => {
  const src = "<script>\n  let n = state(0)\n</script>\n<div><p>/*__cl_end*/ and /*__cl_at:3*/</p><button (click)=\"n++\">{{ '/*__cl_at:1*/' + n }}</button></div>\n"
  for (const target of ['server', 'client'] as const) {
    const out = compile(src, { file: 'm.tscl', target, clientUrl: '/m.js' })
    if (target === 'server') expect(out.code).toContain('/*__cl_end*/ and /*__cl_at:3*/')
    expect(out.code).toContain("'/*__cl_at:1*/' +")
  }
  expect(compile('<p>/*__cl_end*/</p>', { file: 's.tscl', target: 'server' }).code).toContain('/*__cl_end*/')
})

// #884: an @if condition and an @for's list map to where they're written, so a throw in one names its line.
test('#884: an @if condition, an @else if and an @for list map to where they are written, in both modules', () => {
  const src = '<script>\n  let n = state(0)\n  const big = (x) => x > 2\n  const rows = (x) => [x]\n</script>\n\n<div>\n<button (click)="n++">add</button>\n@if (big(n)) {\n  <p>big</p>\n} @else if ( n === 1 ) {\n  <p>one</p>\n}\n<ul>\n  @for (r of rows(n); track r) {\n    <li>{{ r }}</li>\n  }\n</ul>\n</div>\n'
  for (const target of ['server', 'client'] as const) {
    const out = compile(src, { file: 'c.tscl', target, clientUrl: '/c.js' })
    expect(out.code, 'no markers left').not.toMatch(/__cl_(at|end)\b/)
    const read = target === 'client' ? 'n.get()' : 'n'
    const [il, ic] = where(out.code, `big(${read})`)
    expect(lookup(out.map!.mappings, il, ic), `${target} @if`).toEqual(pos(src, 'big(n)) {'))
    const [el, ec] = where(out.code, `${read} === 1`)
    expect(lookup(out.map!.mappings, el, ec), `${target} @else if`).toEqual(pos(src, 'n === 1'))
    const [fl, fc] = where(out.code, `rows(${read})`)
    expect(lookup(out.map!.mappings, fl, fc), `${target} @for`).toEqual(pos(src, 'rows(n);'))
  }
})

test('#884: an @await promise and an @for track key map to where they are written, in both modules', () => {
  const src = '<script>\n  let n = state(0)\n  const load = (x) => Promise.resolve(x)\n  const keyOf = (r) => r\n</script>\n\n<div>\n<button (click)="n++">add</button>\n@await ( load(n) ) {\n  <p>wait</p>\n} @then (v) {\n  <p>{{ v }}</p>\n}\n<ul>\n  @for (r of [n]; track keyOf(r)) {\n    <li>{{ r }}</li>\n  }\n</ul>\n</div>\n'
  for (const target of ['server', 'client'] as const) {
    const out = compile(src, { file: 'a.tscl', target, clientUrl: '/a.js' })
    expect(out.code, 'no markers left').not.toMatch(/__cl_(at|end)\b/)
    if (target === 'client') { // the server renders an island's @await pending, without the promise
      const [al, ac] = where(out.code, 'load(n.get())')
      expect(lookup(out.map!.mappings, al, ac), 'client @await').toEqual(pos(src, 'load(n) )'))
    }
    const [tl, tc] = where(out.code, 'keyOf(r)')
    expect(lookup(out.map!.mappings, tl, tc), `${target} track`).toEqual(pos(src, 'keyOf(r))'))
  }
  // outside an island the server awaits the promise
  const plain = '<div>\n@await ( Promise.resolve(props.x) ) {\n  <p>wait</p>\n} @then (v) {\n  <p>{{ v }}</p>\n}\n</div>\n'
  const out = compile(plain, { file: 'p.tscl', target: 'server' })
  const [l, c] = where(out.code, 'Promise.resolve(props.x)')
  expect(lookup(out.map!.mappings, l, c)).toEqual(pos(plain, 'Promise.resolve(props.x) )'))
})

// #1879 review: an expression written over several lines maps each of its lines, not only its first.
test('#1879 review: a block expression over several lines maps each line to its own', () => {
  const src = '<script>\n  let n = state(0)\n  const big = (x) => x > 2\n  const keyOf = (r) => r\n  const load = (x) => Promise.resolve(x)\n</script>\n\n<div>\n<button (click)="n++">add</button>\n@if (n > 1 &&\n    big(n)) {\n  <p>big</p>\n}\n<ul>\n  @for (r of [n]; track keyOf(\n    r)) {\n    <li>{{ r }}</li>\n  }\n</ul>\n@await (load(\n  n)) {\n  <p>wait</p>\n} @then (v) {\n  <p>{{ v }}</p>\n}\n</div>\n'
  const at = (text: string) => { const i = src.indexOf(text); const before = src.slice(0, i).split('\n'); return [before.length - 1, before.at(-1)!.length] }
  for (const target of ['server', 'client'] as const) {
    const out = compile(src, { file: 'm.tscl', target, clientUrl: '/m.js' })
    const read = target === 'client' ? 'n.get()' : 'n'
    const [il, ic] = where(out.code, `big(${read}) ?`)
    expect(lookup(out.map!.mappings, il, ic), `${target} @if second line`).toEqual(at('big(n)) {'))
    const [tl, tc] = where(out.code, '\n    r)').map((v, i) => (i ? 4 : v + 1))
    expect(lookup(out.map!.mappings, tl!, tc!), `${target} track second line`).toEqual(at('r)) {'))
    if (target === 'client') {
      const [al, ac] = where(out.code, `\n  ${read})`).map((v, i) => (i ? 2 : v + 1))
      expect(lookup(out.map!.mappings, al!, ac!), 'client @await second line').toEqual([at('\n  n)) {')[0]! + 1, 2])
    }
  }
})

// #884 P2: compile() returns a source map for the script: each of its lines in the compiled module maps to its line in
// the .tscl, so stack traces and DevTools point at the component's own line, not the compiled module's.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

// Decodes a v3 map's mappings into [generated line, generated column, source line, source column] (all 0-based).
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function decode(mappings: string): number[][] {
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

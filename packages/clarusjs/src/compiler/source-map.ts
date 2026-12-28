// #884: a v3 source map for a compiled module. The script's statements are copied one line per line (its rewrites never
// add or take a line, splitImports blanks the imports in place), so each of its lines in the module maps to its line in
// the .tscl, at the column the statement starts. A template expression ({{ }}, an (event)'s handler, a reactive
// attribute, an @if condition, an @for list and track key, an @await promise) maps to where it's written: the emitters put it between markers (shared.ts mark()) that compile() turns
// into mappings and takes out. Everything else the compiler wrote maps to nothing, so a stack trace never names a wrong
// line of the component.
// An expression over several lines maps each line's first token to its source line's (the emitters keep its line breaks).

import { MARK } from './shared.ts'

/**
 * A version 3 source map, as Vite and browsers read it: `compile()`'s `map`, the script's lines and the template's
 * expressions mapped to the .tscl.
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#compile
 */
export type SourceMap = { version: 3; sources: string[]; sourcesContent: string[]; names: string[]; mappings: string }

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const vlq = (n: number) => {
  let v = n < 0 ? (-n << 1) | 1 : n << 1, out = ''
  do {
    const digit = v & 31
    v >>>= 5
    out += B64[v ? digit | 32 : digit]
  } while (v)
  return out
}

// What a line starts: the name it declares or the first word it reads (let x, const x and x++ all start "x").
const keyOf = (line: string) => /^(?:export\s+)?(?:async\s+)?(?:(?:let|const|var|function\*?|class)\s+)?([\w$]+)/.exec(line.trim())?.[1]

/**
 * The segments of `code` whose script is `emitted` (the module's copy: dedented and indented, see indentScript), from
 * `script` (the rewritten script, before indenting), which came from `original` (the script with its imports blanked,
 * columns kept) at `start` in the .tscl. A rewrite may join or add lines (#1873 review: a call split over lines, a
 * reseed after it), so each line maps to the source line it starts like, looked for a few lines on, else to nothing.
 * None when the copy isn't found once.
 */
export function scriptSegments(source: string, code: string, track: { script: string; emitted: string }, original: string, start: number): Segment[] {
  const { script, emitted } = track
  if (!emitted) return []
  const at = code.indexOf(emitted)
  if (at < 0 || code.indexOf(emitted, at + 1) >= 0) return []
  const skipped = /^\s*\n/.exec(script)?.[0].split('\n').length ?? 1 // indentScript drops leading blank lines
  const before = source.slice(0, start).split('\n')
  const firstLine = before.length - 1 // the source line the script starts on
  const firstCol = before.at(-1)!.length // a script starting on the <script> tag's own line starts there
  const genFirst = code.slice(0, at).split('\n').length - 1
  const originals = original.split('\n')
  const out: Segment[] = []
  let next = skipped - 1
  emitted.split('\n').forEach((text, i) => {
    const gen = text.search(/\S/), key = keyOf(text)
    // the line it came from: this one or one of the next few that starts the same
    let j = next
    while (key && j < next + 3 && j < originals.length && keyOf(originals[j]!) !== key) j++
    const found = !!key && j < originals.length && keyOf(originals[j]!) === key
    if (gen < 0 || !found) { next++; return }
    out.push([genFirst + i, gen, firstLine + j, originals[j]!.search(/\S/) + (j === 0 ? firstCol : 0)])
    next = j + 1
  })
  return out
}

/** A mapping: [generated line, generated column, source line, source column] (0-based); source line -1: maps to nothing. */
export type Segment = [number, number, number, number]


/** `code` without the emitters' markers (shared.ts mark()), and a segment for each: its expression, then nothing. */
export function templateMarks(code: string, source: string): { code: string; segments: Segment[] } {
  MARK.lastIndex = 0
  const any = MARK.test(code)
  MARK.lastIndex = 0
  if (!any) return { code, segments: [] }
  const starts = [0]
  for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) starts.push(i + 1)
  const lineOf = (offset: number) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid]! <= offset) lo = mid; else hi = mid - 1 } return lo }
  const segments: Segment[] = []
  let out = '', last = 0, line = 0, lineStart = 0
  // The source line of the expression being copied (between its markers), else -1: each line it goes on to maps its
  // first token to the first token of the next source line (#1879 review), as the emitters keep its line breaks.
  let open = -1
  for (const m of code.matchAll(MARK)) {
    const chunk = code.slice(last, m.index)
    for (let i = chunk.indexOf('\n'); i >= 0; i = chunk.indexOf('\n', i + 1)) {
      line++
      lineStart = out.length + i + 1
      if (open >= 0 && ++open < starts.length) {
        const text = source.slice(starts[open], starts[open + 1] ?? source.length)
        segments.push([line, chunk.slice(i + 1).search(/\S|$/), open, text.search(/\S|$/)])
      }
    }
    out += chunk
    last = m.index + m[0].length
    const col = out.length - lineStart
    if (m[1] === undefined) { open = -1; segments.push([line, col, -1, 0]); continue }
    const offset = Number(m[1]), at = lineOf(offset)
    open = at
    segments.push([line, col, at, offset - starts[at]!])
  }
  return { code: out + code.slice(last), segments }
}

/**
 * The map of a module from its segments (script lines and template expressions), or undefined when none maps. `hidden`:
 * ranges blanked in its copy of the source (template comments; a browser module's <script server> block).
 */
export function sourceMap(source: string, file: string, segments: Segment[], hidden: [number, number][] = []): SourceMap | undefined {
  if (!segments.some((s) => s[2] >= 0)) return undefined
  const sorted = [...segments].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const lines: string[][] = []
  let prevLine = 0, prevCol = 0, prevGen = -1, genCol = 0
  for (const [gen, col, line, srcCol] of sorted) {
    while (lines.length <= gen) lines.push([])
    if (gen !== prevGen) { genCol = 0; prevGen = gen }
    const here = lines[gen]!
    // An end with nothing mapped before it on its line marks nothing.
    if (line < 0) { if (here.length) { here.push(vlq(col - genCol)); genCol = col } continue }
    here.push(vlq(col - genCol) + vlq(0) + vlq(line - prevLine) + vlq(srcCol - prevCol))
    genCol = col
    prevLine = line
    prevCol = srcCol
  }
  // Template comments never reach the output, and this copy of the source may (a browser map that keeps it): blanked,
  // its lines and columns kept, only where the parser read one (not in a script or a verbatim element) (#1873 review)
  let shown = source
  for (const [from, to] of hidden) shown = shown.slice(0, from) + shown.slice(from, to).replace(/[^\n]/g, ' ') + shown.slice(to)
  return { version: 3, sources: [file], sourcesContent: [shown], names: [], mappings: lines.map((l) => l.join(',')).join(';') }
}

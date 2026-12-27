// #884 P2: a v3 source map for a compiled module's script. The script's statements are copied one line per line (its
// rewrites never add or take a line, splitImports blanks the imports in place), so each of its lines in the module maps
// to its line in the .tscl, at the column the statement starts. Lines the compiler wrote (props, the template) map to
// nothing, so a stack trace never names a wrong line of the component.
// ponytail: script lines only; template holes and handlers could map too (their offsets are in the IR) if a trace
// through them needs to point at the template.

/**
 * A version 3 source map, as Vite and browsers read it: `compile()`'s `map`, the script's lines mapped to the .tscl.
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
 * The map of `code` whose script is `emitted` (the module's copy: dedented and indented, see indentScript), from
 * `script` (the rewritten script, before indenting), which came from `original` (the script with its imports blanked,
 * columns kept) at `start` in the .tscl. A rewrite may join or add lines (#1873 review: a call split over lines, a
 * reseed after it), so each line maps to the source line it starts like, looked for a few lines on, else to nothing.
 * Undefined when the copy isn't found once.
 */
export function scriptMap(source: string, file: string, code: string, track: { script: string; emitted: string }, original: string, start: number, comments: [number, number][] = []): SourceMap | undefined {
  const { script, emitted } = track
  if (!emitted) return undefined
  const at = code.indexOf(emitted)
  if (at < 0 || code.indexOf(emitted, at + 1) >= 0) return undefined
  const skipped = /^\s*\n/.exec(script)?.[0].split('\n').length ?? 1 // indentScript drops leading blank lines
  const before = source.slice(0, start).split('\n')
  const firstLine = before.length - 1 // the source line the script starts on
  const firstCol = before.at(-1)!.length // a script starting on the <script> tag's own line starts there
  const genFirst = code.slice(0, at).split('\n').length - 1
  const originals = original.split('\n')
  const out: string[] = Array.from({ length: genFirst }, () => '')
  let prevLine = 0, prevCol = 0, next = skipped - 1
  for (const text of emitted.split('\n')) {
    const gen = text.search(/\S/), key = keyOf(text)
    // the line it came from: this one or one of the next few that starts the same
    let j = next
    while (key && j < next + 3 && j < originals.length && keyOf(originals[j]!) !== key) j++
    const found = !!key && j < originals.length && keyOf(originals[j]!) === key
    if (gen < 0 || !found) { out.push(''); next++; continue }
    const col = originals[j]!.search(/\S/) + (j === 0 ? firstCol : 0)
    const line = firstLine + j
    out.push(vlq(gen) + vlq(0) + vlq(line - prevLine) + vlq(col - prevCol))
    prevLine = line
    prevCol = col
    next = j + 1
  }
  // Template comments never reach the output, and this copy of the source may (a browser map that keeps it): blanked,
  // its lines and columns kept, only where the parser read one (not in a script or a verbatim element) (#1873 review)
  let shown = source
  for (const [from, to] of comments) shown = shown.slice(0, from) + shown.slice(from, to).replace(/[^\n]/g, ' ') + shown.slice(to)
  return { version: 3, sources: [file], sourcesContent: [shown], names: [], mappings: out.join(';') }
}

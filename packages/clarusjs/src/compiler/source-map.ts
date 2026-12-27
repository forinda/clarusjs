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

/**
 * The map of `code` whose script is `emitted` (the module's copy: dedented and indented, see indentScript), from
 * `script` (the rewritten script, before indenting), which came from the .tscl's script at `start`. Undefined when the
 * copy can't be placed line for line (not found once, or its rewrite changed its line count from `original`).
 */
export function scriptMap(source: string, file: string, code: string, track: { script: string; emitted: string }, original: string, start: number): SourceMap | undefined {
  const { script, emitted } = track
  if (!emitted || script.split('\n').length !== original.split('\n').length) return undefined
  const at = code.indexOf(emitted)
  if (at < 0 || code.indexOf(emitted, at + 1) >= 0) return undefined
  const skipped = /^\s*\n/.exec(script)?.[0].split('\n').length ?? 1 // indentScript drops leading blank lines
  const before = source.slice(0, start).split('\n')
  const first = before.length - 1 + skipped - 1 // the source line of the copy's first line
  const firstCol = skipped === 1 ? before.at(-1)!.length : 0 // a script starting on the <script> tag's own line
  const genFirst = code.slice(0, at).split('\n').length - 1
  const lines = source.split('\n')
  const out: string[] = Array.from({ length: genFirst }, () => '')
  let prevLine = 0, prevCol = 0
  emitted.split('\n').forEach((text, i) => {
    const gen = text.search(/\S/), line = first + i
    const src = lines[line] ?? ''
    const col = i === 0 && firstCol ? firstCol + src.slice(firstCol).search(/\S/) : src.search(/\S/)
    if (gen < 0 || col < 0) return out.push('')
    out.push(vlq(gen) + vlq(0) + vlq(line - prevLine) + vlq(col - prevCol))
    prevLine = line
    prevCol = col
  })
  return { version: 3, sources: [file], sourcesContent: [source], names: [], mappings: out.join(';') }
}

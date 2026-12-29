// Semantic tokens for the template syntax (directives, block keywords, comments, hole delimiters, binding punctuation
// and names, component tags), so editors without the TextMate grammar colour it. Lexical, like the HTML view: a file
// being typed still gets them. One token per line segment, as LSP requires.

import { closeHole, DIRECTIVE, FOLLOWER, OPENER, scan, tagEnd } from './blank.ts'
import { kebabOf } from './tag-names.ts'

export const TOKEN_TYPES = ['keyword', 'variable', 'operator', 'comment', 'macro', 'type'] as const
export type Token = { line: number; character: number; length: number; type: number }

const T = Object.fromEntries(TOKEN_TYPES.map((t, i) => [t, i])) as Record<(typeof TOKEN_TYPES)[number], number>

/** `components`: the import names; each one's kebab-case tag is coloured too (InfoCard → <info-card>), as namesImport reads it. */
export function tokensOf(source: string, components: Set<string>): Token[] {
  const tags = new Set([...components, ...[...components].map(kebabOf).filter((k) => k.includes('-'))])
  const spans: [number, number, number][] = [] // [start, end, type]
  // <script> and <style> bodies are JavaScript and CSS: jumped over.
  const { scripts, styles, blank, raw } = scan(source)
  const bodies = new Map([...scripts, ...styles, ...raw]) // a verbatim element's content is text (#2061)
  const blanked = new Set(blank.map(([start]) => start)) // a directive the HTML view blanks is one (not a line inside an element)
  let atLineStart = true
  let lost = false // a {{ was found unclosed by a search of the whole file
  for (let i = 0; i < source.length; ) {
    const body = bodies.get(i)
    if (body !== undefined && body > i) { i = body; continue }
    if (atLineStart) {
      atLineStart = false
      const d = DIRECTIVE.exec(source.slice(i, i + 32))
      if (d && blanked.has(i + d[0].length - d[1]!.length)) {
        const at = i + d[0].length - d[1]!.length
        spans.push([at, at + d[1]!.length, T.keyword])
        const eol = source.indexOf('\n', i)
        i = eol === -1 ? source.length : eol
        continue
      }
    }
    const c = source[i]!
    if (c === '\n') { atLineStart = true; i++; continue }
    if (source.startsWith('{{--', i)) {
      const e = source.indexOf('--}}', i + 4)
      const end = e === -1 ? source.length : e + 4
      spans.push([i, end, T.comment])
      i = end
      continue
    }
    if (source.startsWith('{{', i)) {
      spans.push([i, i + 2, T.macro])
      // Nested braces and strings skipped. closeHole returns its limit when it finds no }}: the limit is one past the
      // next {{ (a }} just before it still closes), or past the end of the file.
      const next = source.indexOf('{{', i + 2)
      let limit = next === -1 ? source.length + 1 : next + 1
      let e = closeHole(source, i, limit)
      // A {{ inside the hole (in a string, say): the whole file is searched, until one search finds no }}.
      // ponytail: after that, a hole holding {{ is coloured as unclosed; it keeps many unclosed {{ linear.
      if (e === limit && limit <= source.length && !lost) e = closeHole(source, i, (limit = source.length + 1))
      // Unclosed (being typed, #880): its {{ is marked and the rest of the file is still read.
      if (e === limit) { lost ||= limit > source.length; i += 2; continue }
      spans.push([e - 2, e, T.macro])
      i = e
      continue
    }
    if (c === '@') {
      const b = OPENER.exec(source.slice(i, i + 12)) ?? FOLLOWER.exec(source.slice(i, i + 12))
      if (b) { spans.push([i, i + b[0].length, T.keyword]); i += b[0].length; continue }
    }
    if (c === '<') {
      // An HTML comment is text the compiler copies as is: nothing inside it is template syntax (#2065)
      if (source.startsWith('<!--', i)) { const e = source.indexOf('-->', i + 4); i = e === -1 ? source.length : e + 3; continue }
      const m = /^<\/?([A-Za-z][\w:.-]*)/.exec(source.slice(i, i + 64))
      if (!m) { i++; continue }
      const nameStart = i + m[0].length - m[1]!.length
      if (tags.has(m[1]!)) spans.push([nameStart, nameStart + m[1]!.length, T.type])
      // Binding names in the tag: [x], (x), [(x)].
      let j = i + m[0].length
      const end = tagEnd(source, j) // a `>` in a quoted value doesn't end the tag
      for (const a of source.slice(j, end).matchAll(/(\[\(|\[|\()([\w.:-]+)(\)\]|\]|\))(?==)/g)) {
        const at = j + a.index!
        spans.push([at, at + a[1]!.length, T.operator])
        spans.push([at + a[1]!.length, at + a[1]!.length + a[2]!.length, T.variable])
        const p = at + a[1]!.length + a[2]!.length
        spans.push([p, p + a[3]!.length, T.operator])
      }
      // Holes inside attribute values.
      for (const h of source.slice(j, end).matchAll(/\{\{|\}\}/g)) spans.push([j + h.index!, j + h.index! + 2, T.macro])
      i = end === source.length ? end : end + 1
      continue
    }
    i++
  }
  // Split each span at line breaks, and give line/character.
  const tokens: Token[] = []
  let line = 0
  let lineStart = 0
  let cursor = 0
  for (const [start, end, type] of spans.sort((a, b) => a[0] - b[0])) {
    for (; cursor < start; cursor++) if (source[cursor] === '\n') { line++; lineStart = cursor + 1 }
    let from = start
    for (let k = start; k <= end; k++) {
      if (k === end || source[k] === '\n') {
        if (k > from) tokens.push({ line, character: from - lineStart, length: k - from, type })
        if (k < end) { line++; lineStart = k + 1; from = k + 1 }
      }
    }
    cursor = Math.max(cursor, end)
  }
  return tokens
}

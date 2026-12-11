// The data-cl-swap region of a page, as fragment navigation swaps it: shared by toFragment (handler.ts) and the
// server's page check (data-check.ts, #849), so both see the same region.

const ATTRS = `(?:\\s+[^\\s"'>/=]+(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?)*`
/**
 * The page's markup in document order: comments, end tags and start tags (attributes parsed whole, so tag-shaped text
 * in a quoted value is part of its tag, not a tag). Text between them isn't matched.
 */
const markup = () => new RegExp(`<!--[\\s\\S]*?(?:-->|$)|<\\/([a-zA-Z][\\w-]*)\\s*>|<([a-zA-Z][\\w-]*)(${ATTRS})\\s*\\/?>`, 'g')

/**
 * Comments and raw-text contents (scripts, styles, textareas, the title) blanked out, in one pass over real tags: what
 * is left holds only real tags, at the same positions as in `html`.
 */
export function maskRaw(html: string): string {
  let out = ''
  let at = 0
  const re = markup()
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[0].startsWith('<!--')) { out += html.slice(at, m.index) + ' '.repeat(m[0].length); at = re.lastIndex; continue }
    const tag = m[2]?.toLowerCase()
    if (!tag || !/^(script|style|textarea|title)$/.test(tag)) continue
    const close = new RegExp(`</${tag}\\s*>`, 'gi')
    close.lastIndex = re.lastIndex
    const end = close.exec(html)
    const stop = end ? end.index : html.length
    out += html.slice(at, re.lastIndex) + ' '.repeat(stop - re.lastIndex)
    at = re.lastIndex = stop
  }
  return out + html.slice(at)
}

type Tag = { index: number; end: number; tag: string; close: boolean; names: string[] }

/** Every start and end tag in masked HTML, in order, a start tag's attribute names parsed. */
function* tags(masked: string): Generator<Tag> {
  const re = markup()
  for (let m = re.exec(masked); m; m = re.exec(masked)) {
    if (m[1]) yield { index: m.index, end: re.lastIndex, tag: m[1].toLowerCase(), close: true, names: [] }
    else if (m[2]) yield { index: m.index, end: re.lastIndex, tag: m[2].toLowerCase(), close: false, names: [...m[3]!.matchAll(/\s+([^\s"'>/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/g)].map((a) => a[1]!.toLowerCase()) }
  }
}

/** Every start tag in masked HTML, with its attribute names. */
export function* startTags(masked: string): Generator<Tag> {
  for (const t of tags(masked)) if (!t.close) yield t
}

/**
 * The [start, end) of the first element with a data-cl-swap attribute in masked HTML, its closing tag included;
 * nested tags of the same name are balanced. Undefined when none is marked or it isn't closed (the body swaps).
 */
export function swapRegion(masked: string): [number, number] | undefined {
  let open: Tag | undefined
  let depth = 0
  for (const t of tags(masked)) {
    if (!open) {
      if (t.close || !t.names.includes('data-cl-swap')) continue
      open = t
    }
    if (t.tag !== open.tag) continue
    depth += t.close ? -1 : 1
    if (depth === 0) return [open.index, t.end]
  }
}

// A value as plain text, as a textarea shows it before the editor loads: paragraphs apart by a blank line, a hard break
// as a line break, a mention as @label. DOM-free (it runs on the server).

/**
 * How a value is stored: ProseMirror JSON (an object, or its string) or HTML; or plain text, as a textarea posts it
 * before the editor loads (a field's <name>-format says which).
 * @see https://clarusjs.com/guide/editor-composer#format
 */
export type Format = 'json' | 'html' | 'text'

type JSONNode = { type: string; text?: string; attrs?: Record<string, unknown>; content?: JSONNode[] }

/** An extension's node by name: what gives a leaf's text (a chip's), read from its attributes alone. */
type Leaves = { nodes?: Record<string, { leafText?: (node: never) => string }> }[]
const leafOf = (type: string, extensions: Leaves | undefined) => extensions?.find((e) => e.nodes?.[type]?.leafText)?.nodes![type]!.leafText

const inline = (node: JSONNode, extensions?: Leaves): string => {
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'hard_break') return '\n'
  if (node.type === 'mention') return `@${node.attrs?.label ?? ''}`
  const leaf = leafOf(node.type, extensions)
  if (leaf) {
    try {
      return leaf({ attrs: node.attrs ?? {} } as never)
    } catch {
      return ''
    }
  }
  return (node.content ?? []).map((n) => inline(n, extensions)).join('')
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
/** A numeric reference's character: U+FFFD for one that isn't a character (too large, a surrogate), as browsers do. */
const char = (n: number) => (n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) || n === 0 ? '\uFFFD' : String.fromCodePoint(n))
const decode = (s: string) =>
  s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === '#' ? char(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
      : e.toLowerCase() === 'amp' ? '&' : ENTITIES[e.toLowerCase()] ?? m)

/**
 * The plain text of a value in `format`: 'text' as it is (line endings as LF); an unknown format gives ''. With the
 * editor's `extensions`, a JSON value's own inline nodes (a chip) give their `leafText`, from their attributes.
 * @example
 * plainText('<p>Hi</p><p>there</p>', 'html') // 'Hi\n\nthere'
 * @see https://clarusjs.com/guide/editor-composer#loading
 */
export function plainText(value: unknown, format: Format, extensions?: Leaves): string {
  if (value == null || value === '') return ''
  if (format === 'text') return typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : ''
  if (format !== 'json' && format !== 'html') return ''
  if (format === 'json') {
    // It runs while a page renders: a value that isn't a document gives no text, never an error.
    try {
      const doc = (typeof value === 'string' ? JSON.parse(value) : value) as JSONNode
      return Array.isArray(doc.content) ? doc.content.map((n) => inline(n, extensions)).join('\n\n') : ''
    } catch {
      return ''
    }
  }
  // ponytail: tags stripped by pattern, enough for what the editor's own HTML holds; the editor parses it properly
  // once it loads.
  // a block's end is a mark (\u0000): blocks are joined by a blank line, and line breaks inside them all stay
  const text = String(value)
    .replace(/(<\/(?:p|pre|h[1-6]|li|blockquote|div)>)\s+/gi, '$1') // the source's whitespace between blocks
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|pre|h[1-6]|li|blockquote|div)>/gi, '\u0000')
    .replace(/<[^>]*>/g, '')
  const blocks = decode(text).split('\u0000')
  if (blocks.length > 1 && blocks[blocks.length - 1] === '') blocks.pop()
  return blocks.join('\n\n')
}

// @clarusjs/editor/markdown: a document as Markdown (#1153), with no DOM, so it runs on the server too. Each node and
// mark says how it's written (its spec's `markdown`); one without gives its text. Parsing Markdown is not here.
import { attrValue, UNSAFE_URL } from 'clarusjs/runtime'
import type { Mark, Node, Schema } from 'prosemirror-model'
import type { Extension, MarkdownWriter, MarkSpec, NodeSpec } from './core/extension.ts'
import { buildSchema } from './core/schema.ts'

export type { MarkdownWriter }

const schemas = new WeakMap<readonly Extension<any>[], Schema>()
const schemaOf = (extensions: readonly Extension<any>[]) => {
  let s = schemas.get(extensions)
  if (!s) schemas.set(extensions, (s = buildSchema(extensions)))
  return s
}

/** Characters with a meaning anywhere in a line, escaped; a newline in text is a space (it would start a block). */
const escape = (text: string) => text.replace(/[\\`*_[\]~<]/g, '\\$&').replace(/\r\n?|[\n\u2028\u2029]/g, ' ')
/** What would start a block at a line's start (a heading, a list, a quote), escaped there. */
const escapeLineStarts = (text: string) =>
  text.replace(/(^|\\\n)(#{1,6}|[-+]|\d+(?=\.)|>)(?=[\s.]|$)/g, (_, start: string, lead: string) => start + (/^\d/.test(lead) ? lead + '\\' : '\\' + lead))
/** A link or image destination: never one with an unsafe scheme (a value that skipped validate()); parentheses
 * escaped, spaces encoded, and `&` escaped, so a renderer decoding entities (`javascript&colon;`) gets what was checked. */
export const markdownUrl = (href: unknown) =>
  typeof href !== 'string' || attrValue('href', href, 'a') === UNSAFE_URL ? '' : href.replace(/[()\\&]/g, '\\$&').replace(/\s/g, '%20')
const url = markdownUrl
/** Inline code: a fence longer than any run of backticks inside, padded when the text touches one. */
const codeSpan = (text: string) => {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length))
  const fence = '`'.repeat(longest + 1)
  const pad = /^`|`$/.test(text) || longest ? ' ' : ''
  return fence + pad + text + pad + fence
}

const writer: MarkdownWriter = {
  inline(parent) {
    let out = ''
    let active: readonly Mark[] = []
    const side = (m: Mark, which: 'open' | 'close') => {
      const part = (m.type.spec as MarkSpec).markdown![which]
      return typeof part === 'function' ? part(m) : part
    }
    parent.forEach((child) => {
      const marks = child.marks.filter((m) => (m.type.spec as MarkSpec).markdown && !m.type.spec.code)
      let keep = 0
      while (keep < active.length && keep < marks.length && active[keep]!.eq(marks[keep]!)) keep++
      for (let i = active.length - 1; i >= keep; i--) out += side(active[i]!, 'close')
      for (let i = keep; i < marks.length; i++) out += side(marks[i]!, 'open')
      active = marks
      if (child.isText) out += child.marks.some((m) => m.type.spec.code) ? codeSpan(child.text!) : escape(child.text!)
      // a leaf's text is data (a mention's label): escaped, unlike a node's own markdown()
      else out += (child.type.spec as NodeSpec).markdown?.(child, writer) ?? escape(child.type.spec.leafText?.(child) ?? '')
    })
    for (let i = active.length - 1; i >= 0; i--) out += side(active[i]!, 'close')
    return escapeLineStarts(out)
  },
  blocks(parent, separator = '\n\n') {
    const out: string[] = []
    parent.forEach((child) => out.push(block(child)))
    return out.join(separator)
  },
  escape,
  url,
}

function block(node: Node): string {
  const own = (node.type.spec as NodeSpec).markdown
  if (own) return own(node, writer)
  return node.isTextblock ? writer.inline(node) : writer.blocks(node)
}

/**
 * A document as Markdown: a JSON value (or its string) or a ProseMirror node, with the extensions it was made with.
 * Built-in nodes and marks write CommonMark (GitHub's `~~` and `- [ ]` for strikethrough and tasks); an extension
 * adds its own through `markdown` on a node or mark spec.
 * @example
 * import { toMarkdown } from '@clarusjs/editor/markdown'
 * const prompt = toMarkdown(message.body, richTextExtensions())
 * @see https://clarusjs.com/guide/editor-composer#markdown
 */
export function toMarkdown(value: Node | object | string, extensions: readonly Extension<any>[]): string {
  const doc = typeof value === 'object' && value !== null && 'nodeSize' in value ? (value as Node) : schemaOf(extensions).nodeFromJSON(typeof value === 'string' ? JSON.parse(value) : value)
  return writer.blocks(doc)
}

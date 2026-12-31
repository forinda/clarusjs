// Chips (#1185): an inline token with attributes, configured per use ({{variable}}, #tag), as mention is for @.
import { InputRule } from 'prosemirror-inputrules'
import type { DOMOutputSpec, Node, TagParseRule } from 'prosemirror-model'
import type { Command } from 'prosemirror-state'
import { defineExtension, type Extension, type MarkdownWriter } from '../core/extension.ts'

type Attrs = Record<string, any>

/**
 * chip()'s options.
 * @see https://clarusjs.com/guide/editor-composer#chips
 */
export type ChipOptions = {
  /** The node's name, and its insert command's. */
  name: string
  /** Its attributes; one without a default is required. */
  attrs: Record<string, { default?: unknown }>
  /** Its text: what plainText() and leafText give, and what the default render shows. */
  text: (attrs: Attrs) => string
  /**
   * Its HTML. Each attribute goes in an HTML attribute, so the parse rule is taken from it (or pass `parseDOM`). By
   * default `<span data-chip="name" data-<attr>="…">text</span>`.
   */
  render?: (attrs: Attrs) => DOMOutputSpec
  parseDOM?: TagParseRule[]
  /** Its Markdown (attribute values are data: escape them with `out.escape`); by default its text, escaped. */
  markdown?: (attrs: Attrs, out: MarkdownWriter) => string
  /** Typed in full, a chip: the match's named groups are its attributes (`/\{\{(?<name>\w+)\}\}$/`). */
  match?: RegExp
}

/** The parse rule a render implies: its tag, its fixed attributes, and the attributes that hold each value. */
function parseRuleOf(name: string, render: (attrs: Attrs) => DOMOutputSpec, names: string[]): TagParseRule {
  const probe = Object.fromEntries(names.map((n) => [n, `\u0000${n}`]))
  const spec = render(probe) as unknown as unknown[]
  const attrs = Array.isArray(spec) && spec[1] && typeof spec[1] === 'object' && !Array.isArray(spec[1]) ? (spec[1] as Record<string, unknown>) : {}
  const held: [string, string][] = []
  let selector = String(Array.isArray(spec) ? spec[0] : '')
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v !== 'string') continue
    if (v.startsWith('\u0000')) held.push([k, v.slice(1)])
    else selector += `[${k}="${v.replace(/["\\]/g, '\\$&')}"]`
  }
  if (!held.length) throw new Error(`@clarusjs/editor: chip("${name}"): render must keep its attributes in HTML attributes, or pass parseDOM`)
  for (const [k] of held) selector += `[${k}]`
  return { tag: selector, getAttrs: (el) => Object.fromEntries(held.map(([k, n]) => [n, (el as HTMLElement).getAttribute(k)])) }
}

/**
 * A chip: an inline token, one atom, with attributes. It brings the node, its insert command (`editor.run(name,
 * attrs, range?)`, a suggestion's pick, with a space after it), Backspace removing it whole, and with `match` an input
 * rule. `validate()`, `renderHTML()`, `plainText()` (given the extensions) and `toMarkdown()` handle it.
 * @example
 * const variable = chip({ name: 'variable', attrs: { name: {} }, text: (a) => `{{${a.name}}}`,
 *   render: (a) => ['span', { 'data-var': a.name }, a.name], match: /\{\{(?<name>\w+)\}\}$/ })
 * const tag = chip({ name: 'tag', attrs: { id: {}, label: {} }, text: (a) => '#' + a.label })
 * @see https://clarusjs.com/guide/editor-composer#chips
 */
// Generic over the name, so its command is typed as it (a computed key alone would be any string)
export function chip<N extends string>(options: ChipOptions & { name: N }): Extension<Record<N, (attrs: Attrs, range?: { from: number; to: number }) => Command>> {
  const { name, text } = options
  const names = Object.keys(options.attrs)
  const render = options.render ?? ((a: Attrs) => ['span', { 'data-chip': name, ...Object.fromEntries(names.map((n) => [`data-${n}`, String(a[n])])) }, text(a)])
  const parseDOM = options.parseDOM ?? [parseRuleOf(name, render, names)]
  const required = names.filter((n) => !('default' in options.attrs[n]!))
  return (defineExtension({
    name,
    requires: ['base'],
    nodes: {
      [name]: {
        attrs: options.attrs,
        inline: true, group: 'inline', atom: true, selectable: false,
        parseDOM,
        leafText: (node: Node) => text(node.attrs),
        render: (node: Node) => render(node.attrs),
        markdown: (node: Node, out: MarkdownWriter) => (options.markdown ? options.markdown(node.attrs, out) : out.escape(text(node.attrs))),
      },
    },
    commands: (schema) => ({
      /** Inserts the chip, and a space after it, in place of `range` (a suggestion's typed query) or the selection. */
      [name]: (attrs: Attrs, range?: { from: number; to: number }): Command => (state, dispatch) => {
        const { from, to } = range ?? state.selection
        dispatch?.(state.tr.replaceWith(from, to, [schema.nodes[name]!.create(attrs), schema.text(' ')]).scrollIntoView())
        return true
      },
    }),
    keys: (schema) => ({
      // the chip before the caret goes whole
      Backspace: (state, dispatch) => {
        const { $from, empty } = state.selection
        if (!empty || $from.nodeBefore?.type !== schema.nodes[name]) return false
        dispatch?.(state.tr.delete($from.pos - $from.nodeBefore.nodeSize, $from.pos))
        return true
      },
    }),
    ...(options.match ? {
      inputRules: (schema) => [new InputRule(options.match!, (state, m, start, end) => {
        const attrs = m.groups ?? {}
        if (required.some((n) => attrs[n] === undefined)) return null
        return state.tr.replaceWith(start, end, schema.nodes[name]!.create(attrs))
      })],
    } : {}),
  }) as never)
}

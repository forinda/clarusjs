// An extension: plain data (nodes, marks, commands, keys, input rules, plugins), not a class. Several make an editor's
// schema and behaviour; the same list renders and validates on the server.
import type { InputRule } from 'prosemirror-inputrules'
import type { DOMOutputSpec, MarkSpec as PMMarkSpec, Mark, Node, NodeSpec as PMNodeSpec, Schema } from 'prosemirror-model'
import type { Command, EditorState, Plugin } from 'prosemirror-state'
import type { NodeViewConstructor } from 'prosemirror-view'
import type { EditorPlugin } from './plugin.ts'

/**
 * A node type: ProseMirror's NodeSpec, with `render` (a DOM-free description of its HTML, used in the browser and to
 * render on the server) in place of `toDOM`. Text nodes have none: they are their text.
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export type NodeSpec = PMNodeSpec & {
  render?: (node: Node) => DOMOutputSpec
  /** Its Markdown, for `toMarkdown()` (a node without one gives its text). */
  markdown?: (node: Node, out: MarkdownWriter) => string
}
/**
 * A mark type: ProseMirror's MarkSpec, with `render` in place of `toDOM`.
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export type MarkSpec = PMMarkSpec & {
  render: (mark: Mark, inline: boolean) => DOMOutputSpec
  /** What `toMarkdown()` writes around the marked text (a mark without it leaves its text plain). */
  markdown?: { open: string | ((mark: Mark) => string); close: string | ((mark: Mark) => string) }
}

/**
 * What a node's `markdown()` is given to write its content: its inline content, its child blocks joined by
 * `separator` (a blank line by default), and text escaped for Markdown.
 * @see https://clarusjs.com/guide/editor-composer#markdown
 */
export type MarkdownWriter = {
  inline(node: Node): string
  blocks(node: Node, separator?: string): string
  escape(text: string): string
  /** A URL as a link or image destination: an unsafe one (javascript:) gives "", parentheses and spaces escaped. */
  url(href: string): string
}

/**
 * An editor extension: the nodes and marks it adds to the schema, its commands (by name), keys, input rules and
 * ProseMirror plugins, and the extensions it needs or can't be used with.
 * @example
 * const highlight = defineExtension({ name: 'highlight', marks: { highlight: { render: () => ['mark', 0] } } })
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export type Extension = {
  name: string
  nodes?: Record<string, NodeSpec>
  marks?: Record<string, MarkSpec>
  /** Commands by name: each takes arguments and returns a ProseMirror command, built for the editor's schema. */
  commands?: (schema: Schema) => Record<string, (...args: any[]) => Command>
  keys?: (schema: Schema) => Record<string, Command>
  inputRules?: (schema: Schema) => InputRule[]
  plugins?: (schema: Schema) => Plugin[]
  /** Plugins made with `definePlugin()`, added to each editor as `editor.use()` adds them. */
  use?: EditorPlugin[]
  /**
   * States by name, for `editor.active(name, ...args)` and a toolbar's aria-pressed: asked before the built-in check
   * (a mark at the selection, or a node around it). `heading: (state, level) => …` answers `active('heading', 2)`.
   */
  active?: (schema: Schema) => Record<string, (state: EditorState, ...args: any[]) => boolean>
  /** Node views by node name, in the browser (the server renders `render`): sugar for a plugin's `nodeViews` prop. */
  nodeViews?: (schema: Schema) => Record<string, NodeViewConstructor>
  requires?: string[]
  conflicts?: string[]
}

/**
 * An extension, typed. Plain data in, the same object out.
 * @example
 * const bold = defineExtension({ name: 'bold', marks: { strong: { render: () => ['strong', 0] } } })
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export function defineExtension(extension: Extension): Extension {
  return extension
}

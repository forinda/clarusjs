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
export type Extension<C extends Commands = Commands> = {
  name: string
  nodes?: Record<string, NodeSpec>
  marks?: Record<string, MarkSpec>
  /** Commands by name: each takes arguments and returns a ProseMirror command, built for the editor's schema. */
  commands?: (schema: Schema) => C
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
// The extension is inferred whole (E), so its commands' (state, dispatch) are typed by Extension as before, and its
// commands' types are read from it. One with no commands is Extension<never>: in a list, the ones with commands keep
// their types (an array's element types are reduced to a supertype, and Extension<never> is everyone's subtype).
export function defineExtension<E extends Extension>(extension: E): Extension<CommandsIn<E>> {
  return extension as never
}

/** The commands an extension's `commands` gives (never without them). */
type CommandsIn<E> = E extends { commands?: (schema: Schema) => infer C } ? (C extends Commands ? C : never) : never

/** Commands by name, as an extension gives them: each takes arguments and returns a ProseMirror command. */
export type Commands = Record<string, (...args: any[]) => Command>

type Both<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void ? I : never
/**
 * The commands of a list of extensions, by name (`CommandsOf<[typeof bold, typeof link]>` is `{ bold, link, unlink }`).
 * An extension typed only as `Extension` adds any name (`run(name)` as before).
 */
export type CommandsOf<X extends readonly Extension<any>[]> = Both<X[number] extends infer E ? (E extends Extension<infer C> ? C : never) : never> & {}

type Args<F> = F extends (...args: infer A) => Command ? A : never
/** `editor.commands`: each command run by name, true when it ran. */
export type EditorCommands<C> = { [K in keyof C]: (...args: Args<C[K]>) => boolean }
/** `editor.chain()`: commands one after another, `run()` applying them as one transaction, or none of them. */
export type EditorChain<C> = { [K in Exclude<keyof C, 'focus' | 'run'>]: (...args: Args<C[K]>) => EditorChain<C> } & {
  /** Focuses the editor once the chain has run. */
  focus(): EditorChain<C>
  /** Runs the chain: true when every command could run (then they ran, as one transaction). */
  run(): boolean
}
/** `editor.can()`: whether each command could run now, and `chain()` to ask about several. */
export type EditorCan<C> = { [K in Exclude<keyof C, 'chain'>]: (...args: Args<C[K]>) => boolean } & { chain(): EditorChain<C> }

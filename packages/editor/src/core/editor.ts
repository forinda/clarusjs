// createEditor: a ProseMirror view built from extensions, its value a clarusjs signal in the chosen format, with
// Enter to send (never while an input method is composing), a length limit, and commands by name.
import { batch, derived, effect, state, untrack, type ReadSignal, type Signal } from 'clarusjs/runtime'
import { baseKeymap, chainCommands, newlineInCode } from 'prosemirror-commands'
import { inputRules } from 'prosemirror-inputrules'
import { keymap } from 'prosemirror-keymap'
import { DOMParser, DOMSerializer, Node, type Schema } from 'prosemirror-model'
import { EditorState, Plugin, Selection, TextSelection, type Command, type PluginSpec } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import type { Extension } from './extension.ts'
import { docLength } from './length.ts'
import { fromText, posAtOffset } from './from-text.ts'
import { composing, toPlugins, type EditorPlugin } from './plugin.ts'
import { buildSchema } from './schema.ts'

/**
 * What `createEditor()` takes.
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export type EditorOptions = {
  extensions: Extension[]
  /** How the value is given and emitted: ProseMirror JSON, or HTML. */
  format: 'json' | 'html'
  value?: string | object
  /** Start from plain text instead (a textarea's, with its caret): blank lines make paragraphs. */
  text?: { value: string; caret?: number }
  /** With value: where the cursor starts, as an offset into the value's plain text (a textarea's caret). */
  caret?: number
  editable?: boolean
  /** The editable's accessible name. */
  label?: string
  /**
   * Called with the value when the user sends (Enter, or Mod-Enter); the editor then clears, unless it returns false.
   * Without it the editor has no send: Enter is a new line and Mod-Enter is left to an extension or a plugin.
   */
  onSend?(value: string | object): boolean | void
  /** Enter sends and Shift+Enter is a new line (the default), or Enter is a new line and Mod-Enter sends. */
  enterSends?: boolean
  maxLength?: number
  /**
   * Whether the document can be sent now, for Enter, Mod-Enter and send(). The default: not blank and within the
   * limit. A composer with attachments can send them with no text: `({ blank, over }) => !over && (!blank || files.length > 0)`.
   */
  canSend?(info: { doc: Node; blank: boolean; over: boolean; editor: Editor }): boolean
  /** Called with files pasted or dropped in; they don't go into the document. */
  onFiles?(files: File[]): void
}

/**
 * A running editor.
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export type Editor = {
  /** The value in the chosen format; setting it replaces the document. */
  value: Signal<string | object>
  /** The length in graphemes, a mention counting as its label. */
  length: ReadSignal<number>
  /** The limit (maxLength), if any, and whether the length is past it. */
  maxLength: number | undefined
  over: ReadSignal<boolean>
  /**
   * Whether the person can edit, to change at any time (`editable.set(false)` while a reply streams in). Off, the field
   * is read-only (`contenteditable="false"`, `aria-readonly`), commands don't run, the toolbar disables and suggestions
   * close; the app's own transactions still apply.
   */
  editable: Signal<boolean>
  /** Whether send() would send now: the same check (`canSend`, or not blank and within the limit), for a Send button. */
  sendable: ReadSignal<boolean>
  /** The ProseMirror state, after every change (the selection's too): for toolbars. */
  state: ReadSignal<EditorState>
  /** Runs a command by name (`bold`, `link`, `undo`…), with its arguments: false when it can't run. */
  run(name: string, ...args: unknown[]): boolean
  can(name: string, ...args: unknown[]): boolean
  /** Whether a mark or block is active at the selection, by command name (`bold`) or mark or node name (`strong`). */
  active(name: string, ...args: unknown[]): boolean
  /** Adds a ProseMirror plugin, before the editor's own (its keys come first); returns how to remove it. */
  addPlugin(spec: PluginSpec<any>): () => void
  /** Adds a plugin made with `definePlugin()`, in its priority's place; returns how to remove it. */
  use(plugin: EditorPlugin): () => void
  focus(): void
  /** Selects text from `from` to `to` (a caret at `from` without it), kept inside the document, and focuses. */
  select(from: number, to?: number): void
  clear(): void
  /** Sends if it can (`canSend`; by default, not empty and within the limit): calls `onSend`, clears (unless it returned false), and returns true. */
  send(): boolean
  destroy(): void
  view: EditorView
  schema: Schema
}

const safari = () => typeof navigator !== 'undefined' && /Apple Computer/.test(navigator.vendor)
/** The same value: the same string, or a JSON document equal to it (a copy a parent passes back through [(value)]). */
const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b))
const ALIASES: Record<string, string> = { bold: 'strong', italic: 'em', codeBlock: 'code_block' }

/**
 * Creates an editor inside `element`.
 * @example
 * const editor = createEditor({ element, extensions: composerExtensions(), format: 'json', onSend: post })
 * effect(() => console.log(editor.length.get()))
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export function createEditor(options: EditorOptions & { element: HTMLElement }): Editor {
  const { extensions, format, enterSends = true, maxLength } = options
  // #1164: an editor without onSend (a document, not a composer) has no send: Enter is a new line, Mod-Enter is left
  // to an extension or a plugin, and send() does nothing.
  const sends = !!options.onSend
  const editable = state(options.editable !== false)
  const schema = buildSchema(extensions)
  // no prototype: run('toString') is no command
  const commands: Record<string, (...args: any[]) => Command> = Object.assign(Object.create(null), ...extensions.map((e) => e.commands?.(schema) ?? {}))
  const actives: Record<string, (state: EditorState, ...args: any[]) => boolean> = Object.assign(Object.create(null), ...extensions.map((e) => e.active?.(schema) ?? {}))

  const parse = (value: string | object | undefined): Node => {
    if (value === undefined || value === '') return schema.topNodeType.createAndFill()!
    if (format === 'json') return Node.fromJSON(schema, typeof value === 'string' ? JSON.parse(value) : value)
    // an inert document: nothing in the HTML loads or runs while it's parsed
    const body = document.implementation.createHTMLDocument('').body
    body.innerHTML = String(value)
    return DOMParser.fromSchema(schema).parse(body)
  }
  const serialize = (doc: Node): string | object => {
    if (format === 'json') return doc.toJSON()
    const div = document.createElement('div')
    div.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content))
    return div.innerHTML
  }
  const isBlank = (doc: Node) => doc.textBetween(0, doc.content.size, '\n', (n) => n.type.spec.leafText?.(n) ?? '').trim() === ''

  const hardBreak: Command = (s, dispatch) => {
    if (!schema.nodes.hard_break) return false
    dispatch?.(s.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView())
    return true
  }
  const newLine = chainCommands(newlineInCode, hardBreak)
  let compositionEnd = 0
  // First: input-method Enters, before any binding (an extension's keys included)
  const ime = new Plugin({
    props: {
      handleDOMEvents: { compositionend: () => { compositionEnd = Date.now(); return false } },
      handleKeyDown(view, event) {
        if (event.key !== 'Enter') return false
        // Safari sends a plain Enter right after compositionend; elsewhere (Android) that Enter is the real one
        if (!composing(view, event) && safari() && Date.now() - compositionEnd < 500) { compositionEnd = 0; return true }
        return false
      },
    },
  })
  // An extension's keys, then the built-in Enter: a list's Enter splits its item (#1142); none mid-composition
  const keys = (bindings: Record<string, Command>) => {
    const handle = keymap(bindings).props.handleKeyDown!
    return new Plugin({ props: { handleKeyDown: (view, event) => !composing(view, event) && handle.call(undefined as never, view, event) } })
  }
  // Enter, with the event in hand, when no extension took it (baseKeymap's Enter is taken out below).
  const enter = new Plugin({
    props: {
      handleKeyDown(view, event) {
        if (event.key !== 'Enter' || composing(view, event)) return false
        if (event.shiftKey) return newLine(view.state, view.dispatch)
        if (event.ctrlKey || event.metaKey) return sends && (send(), true)
        if (!sends || !enterSends || view.state.selection.$from.parent.type.spec.code) return baseKeymap.Enter!(view.state, view.dispatch, view)
        send()
        return true
      },
    },
  })
  const { Enter: _enter, 'Mod-Enter': _modEnter, ...baseKeys } = baseKeymap
  const rules = extensions.flatMap((e) => e.inputRules?.(schema) ?? [])
  const plugins = [
    ime,
    ...extensions.map((e) => keys(e.keys?.(schema) ?? {})),
    enter,
    ...(rules.length ? [inputRules({ rules })] : []),
    keymap(baseKeys),
    ...extensions.flatMap((e) => e.plugins?.(schema) ?? []),
    ...extensions.flatMap((e) => (e.nodeViews ? [new Plugin({ props: { nodeViews: e.nodeViews(schema) } })] : [])),
  ]

  const start = options.text ? fromText(schema, options.text.value, options.text.caret) : (() => {
    const doc = parse(options.value)
    return { doc, pos: options.caret === undefined ? undefined : posAtOffset(doc, options.caret) }
  })()
  const initial = EditorState.create({
    schema, plugins, doc: start.doc,
    selection: start.pos === undefined ? (options.text ? Selection.atEnd(start.doc) : undefined) : TextSelection.create(start.doc, start.pos),
  })
  let lastEmitted = serialize(initial.doc)
  const value = state<string | object>(lastEmitted)
  const length = state(docLength(initial.doc))
  const current = state(initial)
  const files = (list: FileList | File[] | undefined) => {
    const all = Array.from(list ?? [])
    if (!all.length || !options.onFiles) return false
    options.onFiles(all)
    return true
  }

  const view = new EditorView(options.element, {
    state: initial,
    editable: () => editable.get(),
    // white-space: pre-wrap, which ProseMirror needs, on the field itself: without it (a page without ui.css),
    // Chromium types a no-break space at a text node's edge, after a mark ends, and it's stored as typed (#1415)
    attributes: () => ({ style: 'white-space: pre-wrap', role: 'textbox', 'aria-multiline': 'true', ...(options.label ? { 'aria-label': options.label } : {}), ...(editable.get() ? {} : { 'aria-readonly': 'true' }) }),
    handlePaste: (_view, event) => files(event.clipboardData?.files),
    handleDrop: (_view, event) => files((event as DragEvent).dataTransfer?.files),
    dispatchTransaction(tr) {
      const next = view.state.apply(tr) // with what plugins append
      // #1233: the value is published before the view updates, so a plugin view's update() reads the value that goes
      // with the document it's given; in a batch, so what the value wakes runs after, with the view updated too.
      // The final document is compared (a plugin may change it after a selection-only transaction).
      batch(() => {
        if (next.doc !== view.state.doc) {
          lastEmitted = serialize(next.doc)
          length.set(docLength(next.doc))
          value.set(lastEmitted)
        }
        view.updateState(next)
        current.set(view.state)
      })
    },
  })

  const replace = (doc: Node, history = true) => {
    const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content)
    if (!history) tr.setMeta('addToHistory', false)
    view.dispatch(tr)
  }
  // the value set from outside (a parent's [(value)]): the document follows
  const stop = effect(() => {
    const v = value.get()
    if (!same(v, lastEmitted)) replace(parse(v), false)
  })

  const clear = () => replace(schema.topNodeType.createAndFill()!)
  const can = (doc: Node) => {
    if (!sends) return false
    const blank = isBlank(doc)
    const over = maxLength !== undefined && docLength(doc) > maxLength
    return options.canSend ? options.canSend({ doc, blank, over, editor }) : !blank && !over
  }
  const send = () => {
    if (!can(view.state.doc)) return false
    if (options.onSend?.(value.get()) === false) return false
    clear()
    return true
  }
  // read-only: no command runs (the toolbar's buttons disable, as can() says)
  const command = (name: string, args: unknown[]) => (editable.get() ? commands[name]?.(...args) : undefined)
  // the view reads editable and its attributes again; current too, so what follows the state (a toolbar) updates
  let wasEditable = editable.get()
  const stopEditable = effect(() => {
    const on = editable.get()
    if (on === wasEditable) return
    wasEditable = on
    untrack(() => {
      view.setProps({})
      current.set(view.state)
    })
  })

  // The plugins around the editor's own: addPlugin's (the latest first), then use()'s before-editor ones, in the order
  // used; use()'s after-editor ones after them (#1515).
  const added: Plugin[] = [], before: Plugin[] = [], after: Plugin[] = []
  const reconfigure = () => {
    view.updateState(view.state.reconfigure({ plugins: [...added, ...before, ...plugins, ...after] }))
    current.set(view.state)
  }
  const add = (list: Plugin[], to: Plugin[], last?: boolean) => {
    if (last) to.push(...list)
    else to.unshift(...list)
    reconfigure()
    return () => {
      if (view.isDestroyed) return
      for (const p of list) to.splice(to.indexOf(p), 1)
      reconfigure()
    }
  }

  const editor: Editor = {
    value,
    length,
    maxLength,
    over: derived(() => maxLength !== undefined && length.get() > maxLength),
    editable,
    sendable: derived(() => can(current.get().doc)),
    state: current,
    view,
    schema,
    run: (name, ...args) => command(name, args)?.(view.state, view.dispatch, view) ?? false,
    can: (name, ...args) => command(name, args)?.(view.state) ?? false,
    active(name, ...args) {
      // an extension's own state first (#1140)
      if (actives[name]) return actives[name]!(view.state, ...args)
      // a command's name (bold, bulletList) or a type's (strong, bullet_list)
      const n = ALIASES[name] ?? (schema.marks[name] || schema.nodes[name] ? name : name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()))
      const { $from, from, to, empty } = view.state.selection
      const mark = schema.marks[n]
      if (mark) return empty ? !!mark.isInSet(view.state.storedMarks ?? $from.marks()) : view.state.doc.rangeHasMark(from, to, mark)
      const type = schema.nodes[n]
      if (!type) return false
      // a node around the selection, at any depth (a list around a list item's paragraph), with the attributes asked
      const attrs = args[0] && typeof args[0] === 'object' ? (args[0] as Record<string, unknown>) : {}
      for (let d = $from.depth; d >= 0; d--) {
        const node = $from.node(d)
        if (node.type === type && Object.entries(attrs).every(([k, v]) => node.attrs[k] === v)) return true
      }
      return false
    },
    addPlugin: (spec) => add([new Plugin(spec)], added),
    use: (plugin) => add(toPlugins(plugin, () => editor), plugin.priority === 'after-editor' ? after : before, true),
    focus: () => view.focus(),
    select: (from, to = from) => {
      const size = view.state.doc.content.size
      const at = (n: number) => Math.max(0, Math.min(n, size))
      view.dispatch(view.state.tr.setSelection(TextSelection.between(view.state.doc.resolve(at(from)), view.state.doc.resolve(at(to)))))
      view.focus()
    },
    clear,
    send,
    destroy() { stop(); stopEditable(); view.destroy() },
  }
  for (const e of extensions) for (const p of e.use ?? []) editor.use(p)
  return editor
}

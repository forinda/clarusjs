// createEditorCore (#2074 P1): the editor without clarusjs signals, so it runs with any framework or none. Its state is
// a snapshot store (get/subscribe) and its changes are events (on/off). createEditor() (editor.ts) is this editor with
// its signals, built over the same object. Nothing reactive comes from clarusjs here: only the attribute checks
// (attrValue, UNSAFE_URL) the schema and extensions use, which a bundler keeps alone.
import { baseKeymap, chainCommands, newlineInCode } from 'prosemirror-commands'
import { inputRules } from 'prosemirror-inputrules'
import { keymap } from 'prosemirror-keymap'
import { DOMParser, DOMSerializer, Node, type Schema } from 'prosemirror-model'
import { EditorState, Plugin, Selection, TextSelection, type Command, type PluginSpec, type Transaction } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import type { CommandsOf, EditorCan, EditorChain, EditorCommands, Extension } from './extension.ts'
import { docLength } from './length.ts'
import { fromText, posAtOffset } from './from-text.ts'
import { composing, toPlugins, type EditorPlugin } from './plugin.ts'
import { buildSchema } from './schema.ts'

/**
 * What `createEditorCore()` takes: `createEditor()`'s options, `canSend` given the core.
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export type EditorCoreOptions<E = EditorCore> = {
  element: HTMLElement
  extensions: readonly Extension<any>[]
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
  canSend?(info: { doc: Node; blank: boolean; over: boolean; editor: E }): boolean
  /** Called with files pasted or dropped in; they don't go into the document. */
  onFiles?(files: File[]): void
}

/**
 * The editor's state at one moment, from `get()`: the same object until the editor changes, so a framework can
 * compare it by identity (React's `useSyncExternalStore`).
 */
export type EditorSnapshot = {
  /** The value in the chosen format. */
  value: string | object
  /** The length in graphemes, a mention counting as its label. */
  length: number
  /** Whether the length is past `maxLength`. */
  over: boolean
  editable: boolean
  /** Whether send() would send now. */
  sendable: boolean
  /** The ProseMirror state (the selection's too): for toolbars. */
  state: EditorState
}

/**
 * The editor's events, for `on()`, each with what it's given.
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export type EditorEvents = {
  /** Every transaction, once the view shows it. */
  transaction: { transaction: Transaction; state: EditorState; prev: EditorState; docChanged: boolean }
  /** The document changed: its new value. */
  update: { value: string | object }
  /** Only the selection changed. */
  selectionUpdate: { state: EditorState }
  focus: { event: FocusEvent }
  blur: { event: FocusEvent }
  /** A send went through (`onSend` didn't return false), with the value sent, before the editor clears. */
  send: { value: string | object }
  /** Files were pasted or dropped, and `onFiles` took them. */
  files: { files: File[] }
  /** The editor is going: the last event. */
  destroy: Record<string, never>
}

/**
 * A running editor, framework-free.
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export type EditorCore<C = {}> = {
  /** The editor's state now: the same object until it changes. */
  get(): EditorSnapshot
  /** Called after every change (a transaction, `setEditable`); returns how to stop. */
  subscribe(listener: () => void): () => void
  /** Listens to an event; returns how to stop. */
  on<K extends keyof EditorEvents>(event: K, listener: (info: EditorEvents[K]) => void): () => void
  off<K extends keyof EditorEvents>(event: K, listener: (info: EditorEvents[K]) => void): void
  /** Replaces the document with a value in the chosen format, without an undo step. */
  setValue(value: string | object): void
  /** Off, the field is read-only (`contenteditable="false"`, `aria-readonly`) and commands don't run. */
  setEditable(editable: boolean): void
  /** The limit (maxLength), if any. */
  maxLength: number | undefined
  /** Runs a command by name (`bold`, `link`, `undo`…), with its arguments: false when it can't run. */
  run(name: string, ...args: unknown[]): boolean
  /** Whether a command could run now, by name; with no arguments, each command's check and a chain's (`can().bold()`). */
  can(name: string, ...args: unknown[]): boolean
  can(): EditorCan<C>
  /** The extensions' commands, typed by them: `editor.commands.bold()`, true when it ran. */
  commands: EditorCommands<C>
  /** Commands one after another, as one transaction (or none, when one can't run): `editor.chain().focus().bold().run()`. */
  chain(): EditorChain<C>
  /** Whether a mark or block is active at the selection, by command name (`bold`) or mark or node name (`strong`). */
  active(name: string, ...args: unknown[]): boolean
  /** `active()`, under the name other editors give it: `isActive('link')`, `isActive('heading', 2)`. */
  isActive(name: string, ...args: unknown[]): boolean
  /** The attributes of a mark at the selection, or of the nearest node of a type around it (`{}` when there is none). */
  getAttributes(name: string): Record<string, unknown>
  /** Adds a ProseMirror plugin, before the editor's own (its keys come first); returns how to remove it. */
  addPlugin(spec: PluginSpec<any>): () => void
  /** Adds a plugin made with `definePlugin()`, in its priority's place; returns how to remove it. */
  use(plugin: EditorPlugin<EditorCore>): () => void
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

/**
 * How createEditor() binds its signals to the core: `wrap` runs each change (its signals' batch), `doc` and `state`
 * publish inside it, `doc` before the view updates (#1233); `ready` adds the signals before any plugin sees the editor,
 * given the send check (its `sendable` signal tracks what `canSend` reads).
 * @internal
 */
export type Binding = {
  wrap(fn: () => void): void
  doc(value: string | object, length: number): void
  state(state: EditorState, editable: boolean): void
  ready(core: EditorCore, sendable: (doc: Node) => boolean): void
  destroy(): void
}

const safari = () => typeof navigator !== 'undefined' && /Apple Computer/.test(navigator.vendor)
const ALIASES: Record<string, string> = { bold: 'strong', italic: 'em', codeBlock: 'code_block' }

/**
 * Creates an editor inside `element`, with no framework: read it with `get()`, follow it with `subscribe()` or `on()`.
 * @example
 * const editor = createEditorCore({ element, extensions: composerExtensions(), format: 'json', onSend: post })
 * editor.on('update', ({ value }) => save(value))
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export function createEditorCore<X extends readonly Extension<any>[]>(options: EditorCoreOptions & { extensions: X }): EditorCore<CommandsOf<X>> {
  return makeCore(options) as EditorCore<any>
}

/** The core, with createEditor()'s binding when it has one. @internal */
export function makeCore(options: EditorCoreOptions<any>, binding?: Binding): EditorCore {
  const { extensions, format, enterSends = true, maxLength } = options
  // #1164: an editor without onSend (a document, not a composer) has no send: Enter is a new line, Mod-Enter is left
  // to an extension or a plugin, and send() does nothing.
  const sends = !!options.onSend
  let editable = options.editable !== false
  const schema = buildSchema(extensions)
  // no prototype: run('toString') is no command
  const commands: Record<string, (...args: any[]) => Command> = Object.assign(Object.create(null), ...extensions.map((e) => e.commands?.(schema) ?? {}))
  const actives: Record<string, (state: EditorState, ...args: any[]) => boolean> = Object.assign(Object.create(null), ...extensions.map((e) => e.active?.(schema) ?? {}))
  // Listeners by event; subscribe()'s under '' (after every change)
  const listeners: Record<string, Set<(info: any) => void>> = {}
  const emit = (event: keyof EditorEvents | '', info?: unknown) => { for (const fn of [...(listeners[event] ?? [])]) fn(info) }
  let snapshot: EditorSnapshot | undefined
  // Each change's notifications, with its own values, in the order the changes happened: one made while listeners
  // run (a subscriber's setValue()) is told after the change it came from (#2112 review). A listener that throws
  // doesn't stop later ones from being told.
  const queue: (() => void)[] = []
  let draining = false
  // dispatches under way: the queue drains once the outermost is done (a plugin's change callback, or an effect of the
  // binding's, may dispatch in the middle of one)
  let depth = 0
  const drain = () => {
    if (draining || depth) return
    draining = true
    try { while (queue.length) queue.shift()!() } finally { draining = false }
  }
  const notify = (fn: () => void) => {
    queue.push(fn)
    drain()
  }
  // The snapshot goes stale before anything can read the change (a plugin view, the binding's effects)
  const stale = () => { snapshot = undefined }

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
  let length = docLength(initial.doc)
  const files = (list: FileList | File[] | undefined) => {
    const all = Array.from(list ?? [])
    if (!all.length || !options.onFiles) return false
    options.onFiles(all)
    emit('files', { files: all })
    return true
  }
  const wrap = binding ? binding.wrap : (fn: () => void) => fn()

  const view = new EditorView(options.element, {
    state: initial,
    editable: () => editable,
    // white-space: pre-wrap, which ProseMirror needs, on the field itself: without it (a page without ui.css),
    // Chromium types a no-break space at a text node's edge, after a mark ends, and it's stored as typed (#1415)
    attributes: () => ({ style: 'white-space: pre-wrap', role: 'textbox', 'aria-multiline': 'true', ...(options.label ? { 'aria-label': options.label } : {}), ...(editable ? {} : { 'aria-readonly': 'true' }) }),
    handlePaste: (_view, event) => files(event.clipboardData?.files),
    handleDrop: (_view, event) => files((event as DragEvent).dataTransfer?.files),
    handleDOMEvents: {
      focus: (_view, event) => (emit('focus', { event }), false),
      blur: (_view, event) => (emit('blur', { event }), false),
    },
    dispatchTransaction(tr) {
      const prev = view.state
      const next = prev.apply(tr) // with what plugins append
      // The final document is compared (a plugin may change it after a selection-only transaction).
      const docChanged = next.doc !== prev.doc
      // #1233: the value is published before the view updates, so a plugin view's update() reads the value that goes
      // with the document it's given; the binding's signals in a batch, so what they wake runs after, with the view
      // updated too.
      stale()
      const value = docChanged ? serialize(next.doc) : lastEmitted
      // Queued with its own state before the view updates: a change made while it does (a plugin's change callback,
      // the binding's effects at the batch's end) is told after this one (#2112 review)
      const state = next
      queue.push(() => {
        emit('')
        emit('transaction', { transaction: tr, state, prev, docChanged })
        if (docChanged) emit('update', { value })
        else if (!state.selection.eq(prev.selection)) emit('selectionUpdate', { state })
      })
      depth++
      try {
        wrap(() => {
          if (docChanged) {
            lastEmitted = value
            length = docLength(next.doc)
            binding?.doc(value, length)
          }
          view.updateState(next)
          binding?.state(view.state, editable)
        })
      } finally { depth-- }
      drain()
    },
  })

  const replace = (doc: Node, history = true) => {
    const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content)
    if (!history) tr.setMeta('addToHistory', false)
    view.dispatch(tr)
  }
  const clear = () => replace(schema.topNodeType.createAndFill()!)
  const sendable = (doc: Node) => {
    if (!sends) return false
    const blank = isBlank(doc)
    const over = maxLength !== undefined && docLength(doc) > maxLength
    return options.canSend ? options.canSend({ doc, blank, over, editor: core as any }) : !blank && !over
  }
  const send = () => {
    if (!sendable(view.state.doc)) return false
    const value = lastEmitted
    if (options.onSend?.(value) === false) return false
    emit('send', { value })
    clear()
    return true
  }
  // read-only: no command runs (the toolbar's buttons disable, as can() says)
  const command = (name: string, args: unknown[]) => (editable ? commands[name]?.(...args) : undefined)
  // A chain's commands share one transaction: each sees the state as the ones before left it (Tiptap's chainable
  // state), dry (can().chain()) too, which then dispatches nothing. Commands are looked up when it runs, so a chain
  // made before the editor went read-only doesn't run. Plugin states don't advance within a chain, so undo and redo
  // only run alone in one (#2114 review).
  const chain = (dry?: boolean) => {
    const steps: [string, unknown[]][] = []
    let focus = false
    const self: any = new Proxy({}, {
      get: (_, name: string) => name === 'then' ? undefined : name === 'focus' ? () => ((focus = true), self) : name === 'run' ? () => {
        if (steps.length > 1 && steps.some(([n]) => n === 'undo' || n === 'redo')) return false
        const tr = view.state.tr
        const state = Object.create(view.state, { tr: { get: () => tr }, doc: { get: () => tr.doc }, selection: { get: () => tr.selection }, storedMarks: { get: () => tr.storedMarks } })
        if (!steps.every(([n, args]) => command(n, args)?.(state, () => {}, view))) return false
        if (dry) return true
        // what ran may have set only metadata (a ghost text's dismissal): dispatched all the same
        if (steps.length) view.dispatch(tr)
        if (focus) view.focus()
        return true
      } : (...args: unknown[]) => (steps.push([name, args]), self),
    })
    return self
  }
  // a command's name (bold, bulletList) or a type's (strong, bullet_list), for active() and getAttributes()
  const typeName = (name: string) => ALIASES[name] ?? (schema.marks[name] || schema.nodes[name] ? name : name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()))

  // The plugins around the editor's own: addPlugin's (the latest first), then use()'s before-editor ones, in the order
  // used; use()'s after-editor ones after them (#1515).
  const added: Plugin[] = [], before: Plugin[] = [], after: Plugin[] = []
  const reconfigure = () => {
    stale()
    view.updateState(view.state.reconfigure({ plugins: [...added, ...before, ...plugins, ...after] }))
    binding?.state(view.state, editable)
    notify(() => emit(''))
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

  const core: EditorCore = {
    get() {
      if (snapshot) return snapshot
      const doc = view.state.doc
      let can: boolean | undefined
      return (snapshot = {
        value: lastEmitted,
        length,
        over: maxLength !== undefined && length > maxLength,
        editable,
        // Asked when read, once per snapshot: a canSend can read the rest of the snapshot (#2112 review).
        // ponytail: a canSend that reads the app's own state (its attachments) is asked again at the editor's next
        // change, not when that state changes; createEditor()'s `sendable` signal follows both. Upgrade path: a
        // `refresh()` for the app to call.
        get sendable() { return (can ??= sendable(doc)) },
        state: view.state,
      })
    },
    subscribe: (listener) => core.on('' as never, listener),
    on(event, listener) {
      (listeners[event] ??= new Set()).add(listener)
      return () => core.off(event, listener)
    },
    off: (event, listener) => void listeners[event]?.delete(listener),
    setValue(value) {
      if (value !== lastEmitted) replace(parse(value), false)
    },
    setEditable(on) {
      if (on === editable) return
      editable = on
      stale()
      // the view reads editable and its attributes again; the state's followers too (a toolbar's disabled buttons)
      view.setProps({})
      binding?.state(view.state, editable)
      notify(() => emit(''))
    },
    maxLength,
    view,
    schema,
    run: (name, ...args) => command(name, args)?.(view.state, view.dispatch, view) ?? false,
    can: ((name?: string, ...args: unknown[]) => name === undefined
      ? new Proxy({}, { get: (_, n: string) => n === 'chain' ? () => chain(true) : (...a: unknown[]) => core.can(n, ...a) })
      : command(name, args)?.(view.state) ?? false) as EditorCore['can'],
    commands: Object.fromEntries(Object.keys(commands).map((name) => [name, (...args: unknown[]) => core.run(name, ...args)])),
    chain: () => chain(),
    isActive: (name, ...args) => core.active(name, ...args),
    getAttributes(name) {
      const n = typeName(name)
      const { $from, from, to, empty } = view.state.selection
      const mark = schema.marks[n]
      if (mark) {
        let found = mark.isInSet(empty ? view.state.storedMarks ?? $from.marks() : [])
        if (!empty) view.state.doc.nodesBetween(from, to, (node) => { found ??= mark.isInSet(node.marks) })
        return { ...found?.attrs }
      }
      // a selected node (an image) first: it isn't among $from's ancestors
      const selected = (view.state.selection as { node?: Node }).node
      if (selected?.type.name === n) return { ...selected.attrs }
      for (let d = $from.depth; d >= 0; d--) if ($from.node(d).type.name === n) return { ...$from.node(d).attrs }
      return {}
    },
    active(name, ...args) {
      // an extension's own state first (#1140)
      if (actives[name]) return actives[name]!(view.state, ...args)
      const n = typeName(name)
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
    // A plugin gets the editor it was added to: this core, or createEditor()'s editor with its signals
    use: (plugin) => add(toPlugins(plugin, () => core), plugin.priority === 'after-editor' ? after : before, true),
    focus: () => view.focus(),
    select: (from, to = from) => {
      const size = view.state.doc.content.size
      const at = (n: number) => Math.max(0, Math.min(n, size))
      view.dispatch(view.state.tr.setSelection(TextSelection.between(view.state.doc.resolve(at(from)), view.state.doc.resolve(at(to)))))
      view.focus()
    },
    clear,
    send,
    destroy() {
      emit('destroy', {})
      binding?.destroy()
      view.destroy()
    },
  }
  binding?.ready(core, sendable)
  // An extension's plugins get the editor they're in: createEditor()'s (with signals) when it made this one
  for (const e of extensions) for (const p of e.use ?? []) core.use(p as EditorPlugin<any>)
  return core
}


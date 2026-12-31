// createEditor: the editor (core.ts, #2074 P1) with clarusjs signals: its value, length, state and the rest follow the
// core's changes, and setting the value or editable from outside reaches it.
import { batch, derived, effect, state, untrack, type ReadSignal, type Signal } from 'clarusjs/runtime'
import type { EditorState } from 'prosemirror-state'
import { makeCore, type EditorCore, type EditorCoreOptions } from './core.ts'
import type { CommandsOf, Extension } from './extension.ts'
import { followers } from './follow.ts'
import type { EditorPlugin } from './plugin.ts'

/**
 * What `createEditor()` takes.
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export type EditorOptions = Omit<EditorCoreOptions<Editor<any>>, 'element'>

/**
 * A running editor: the core (`get`, `subscribe`, `on`, commands, send) with clarusjs signals.
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export type Editor<C = {}> = Omit<EditorCore<C>, 'use'> & {
  /** The value in the chosen format; setting it replaces the document. */
  value: Signal<string | object>
  /** The length in graphemes, a mention counting as its label. */
  length: ReadSignal<number>
  /** Whether the length is past maxLength. */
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
  /** Adds a plugin made with `definePlugin()`, in its priority's place; returns how to remove it. */
  use(plugin: EditorPlugin): () => void
}

/** The same value: the same string, or a JSON document equal to it (a copy a parent passes back through [(value)]). */
const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b))

/**
 * Creates an editor inside `element`.
 * @example
 * const editor = createEditor({ element, extensions: composerExtensions(), format: 'json', onSend: post })
 * effect(() => console.log(editor.length.get()))
 * @see https://clarusjs.com/guide/editor-composer#the-core
 */
export function createEditor<X extends readonly Extension<any>[]>(options: EditorOptions & { element: HTMLElement; extensions: X }): Editor<CommandsOf<X>> {
  let editor!: Editor
  let stops: (() => void)[] = []
  const value = state<string | object>('')
  const length = state(0)
  const editable = state(options.editable !== false)
  let current!: Signal<EditorState>
  makeCore(options, {
    wrap: batch,
    doc(v, n) {
      length.set(n)
      value.set(v)
    },
    state(s, on) {
      current.set(s)
      editable.set(on)
    },
    ready(core, sendable) {
      const now = core.get()
      value.set(now.value)
      length.set(now.length)
      current = state(now.state)
      editor = Object.assign(core, {
        value, length, editable, state: current as ReadSignal<EditorState>,
        over: derived(() => core.maxLength !== undefined && length.get() > core.maxLength),
      }) as unknown as Editor
      // after the signals are attached: a derived runs at once, and canSend may read them (#2112 review)
      editor.sendable = derived(() => sendable(current.get().doc))
      // behaviours follow it as an effect: the signals their callbacks read wake them too (#2117 review)
      followers.set(editor, (update) => effect(() => {
        current.get()
        editable.get()
        update()
      }))
      // the value or editable set from outside (a parent's [(value)], editable.set(false)): the core follows
      stops = [
        effect(() => {
          const v = value.get()
          untrack(() => { if (!same(v, core.get().value)) core.setValue(v) })
        }),
        effect(() => {
          const on = editable.get()
          untrack(() => core.setEditable(on))
        }),
      ]
    },
    destroy: () => { for (const stop of stops) stop() },
  })
  return editor as never
}

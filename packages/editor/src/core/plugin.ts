// definePlugin (#1515): the editor's events by name, each handler given the Editor, ProseMirror kept inside. Built into a
// ProseMirror plugin by toPlugin(), which editor.use() and an extension's `use` go through.
import { keymap } from 'prosemirror-keymap'
import type { Node } from 'prosemirror-model'
import { Plugin, type EditorState, type PluginSpec } from 'prosemirror-state'
import type { DecorationSource, EditorView } from 'prosemirror-view'
import type { Editor } from './editor.ts'

/** The top-level block under the pointer: its node, position and element. */
export type HoveredBlock = { node: Node; pos: number; dom: HTMLElement }

/**
 * A plugin made of the editor's events, for `editor.use()` or an extension's `use`.
 * @see https://clarusjs.com/guide/editor-composer#plugins
 */
export type EditorPlugin = {
  /** Keys by keymap name (`Mod-k`, `Shift-Enter`); true takes the key. None runs while an input method is composing. */
  keys?: Record<string, (editor: Editor) => boolean>
  /** After each transaction that changed the document, the selection or the stored marks: which of them changed. */
  change?(editor: Editor, info: { doc: boolean; selection: boolean; marks: boolean; state: EditorState; prev: EditorState }): void
  focus?(editor: Editor, event: FocusEvent): void
  blur?(editor: Editor, event: FocusEvent): void
  /** Text, HTML and files pasted; true takes the paste. Files go to `onFiles` first, when the editor has it. */
  paste?(editor: Editor, info: { text: string; html: string; files: File[]; event: ClipboardEvent }): boolean
  /** Files dropped at a position; true takes the drop. Files go to `onFiles` first, when the editor has it. */
  drop?(editor: Editor, info: { files: File[]; pos: number | null; event: DragEvent }): boolean
  /** A click at a position, with the node there (null at the end of a block); true takes it. */
  click?(editor: Editor, info: { pos: number; node: Node | null; event: MouseEvent }): boolean
  /** The top-level block under the pointer, each time it changes (null once the pointer leaves): for a drag handle. */
  hover?(editor: Editor, info: { pos: number | null; block: HoveredBlock | null }): void
  /** Decorations for the state: search hits, a diff, a placeholder. */
  decorations?(state: EditorState): DecorationSource | null | undefined
  /** Once the plugin is in; what it returns runs when it goes (or the editor is destroyed). */
  mount?(editor: Editor): void | (() => void)
  /** Before the editor's own plugins (the default: its keys come first) or after them. Plugins of one priority run in the order used. */
  priority?: 'before-editor' | 'after-editor'
  /** A ProseMirror plugin spec for anything the rest doesn't cover, added beside it. */
  plugin?: PluginSpec<any>
}

/**
 * A plugin, typed. Plain data in, the same object out.
 * @example
 * const off = editor.use(definePlugin({ keys: { 'Mod-k': () => (openLink(), true) }, blur: () => closeMenus() }))
 * @see https://clarusjs.com/guide/editor-composer#plugins
 */
export function definePlugin(plugin: EditorPlugin): EditorPlugin {
  return plugin
}

// an input method confirming a word: no key binding's (Chrome sends keyCode 229; Safari a plain Enter just after)
export const composing = (view: EditorView, event: KeyboardEvent) => event.isComposing || event.keyCode === 229 || view.composing

/** The ProseMirror plugins for one EditorPlugin, for an editor. */
export function toPlugins(p: EditorPlugin, editor: () => Editor): Plugin[] {
  const ed = editor
  let hovered: number | null | undefined
  const files = (list: FileList | undefined | null) => Array.from(list ?? [])
  const key = p.keys && keymap(Object.fromEntries(Object.entries(p.keys).map(([name, fn]) => [name, () => fn(ed())])))
  const spec: PluginSpec<any> = {
    props: {
      handleKeyDown: key ? (view, event) => !composing(view, event) && key.props.handleKeyDown!.call(undefined as never, view, event) : undefined,
      handlePaste: p.paste && ((_view, event) => p.paste!(ed(), {
        text: event.clipboardData?.getData('text/plain') ?? '', html: event.clipboardData?.getData('text/html') ?? '', files: files(event.clipboardData?.files), event,
      })),
      handleDrop: p.drop && ((view, event) => p.drop!(ed(), {
        files: files((event as DragEvent).dataTransfer?.files), pos: view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null, event: event as DragEvent,
      })),
      handleClick: p.click && ((view, pos, event) => p.click!(ed(), { pos, node: view.state.doc.nodeAt(pos), event })),
      decorations: p.decorations,
      handleDOMEvents: {
        focus: (_view, event) => (p.focus?.(ed(), event), false),
        blur: (_view, event) => (p.blur?.(ed(), event), false),
        ...(p.hover && {
          mousemove: (view, event) => {
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
            const $pos = at && view.state.doc.resolve(Math.min(at.inside >= 0 ? at.inside : at.pos, view.state.doc.content.size))
            const pos = $pos && $pos.depth ? $pos.before(1) : null
            if (pos === hovered) return false
            hovered = pos
            p.hover!(ed(), { pos, block: pos === null ? null : { node: view.state.doc.nodeAt(pos)!, pos, dom: view.nodeDOM(pos) as HTMLElement } })
            return false
          },
          mouseleave: () => {
            if (hovered !== null && hovered !== undefined) p.hover!(ed(), { pos: null, block: null })
            hovered = null
            return false
          },
        }),
      },
    },
    view: (p.change || p.mount) ? () => {
      const cleanup = p.mount?.(ed())
      return {
        update(view, prev) {
          const state = view.state
          const doc = state.doc !== prev.doc, selection = !state.selection.eq(prev.selection)
          const marks = state.storedMarks !== prev.storedMarks
          if (doc || selection || marks) p.change?.(ed(), { doc, selection, marks, state, prev })
        },
        destroy: () => { if (typeof cleanup === 'function') cleanup() },
      }
    } : undefined,
  }
  return [new Plugin(spec), ...(p.plugin ? [new Plugin(p.plugin)] : [])]
}

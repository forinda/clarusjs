// Moving blocks (#1187): the top-level block with the caret moves up or down by command and key, and an optional
// handle beside the block under the pointer drags it through ProseMirror's own drag and drop.
import { NodeSelection, Plugin, TextSelection, type Command, type EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { defineExtension, type Extension } from '../core/extension.ts'

/** Swaps the caret's top-level block with the one above (-1) or below (1), the caret staying where it was in it. */
const move = (dir: -1 | 1): Command => (state, dispatch) => {
  const { $from } = state.selection
  if ($from.depth < 1) return false
  const index = $from.index(0)
  const other = index + dir
  if (other < 0 || other >= state.doc.childCount) return false
  const node = state.doc.child(index)
  const next = state.doc.child(other)
  const start = $from.before(1)
  const [from, to] = dir < 0 ? [start - next.nodeSize, start + node.nodeSize] : [start, start + node.nodeSize + next.nodeSize]
  if (dispatch) {
    const tr = state.tr.replaceWith(from, to, dir < 0 ? [node, next] : [next, node])
    const moved = dir < 0 ? from : from + next.nodeSize
    dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(moved + (state.selection.from - start)))).scrollIntoView())
  }
  return true
}

/** The position before the top-level block whose DOM holds `target`, or -1. */
function blockAt(view: EditorView, target: EventTarget | null): number {
  let el = target as HTMLElement | null
  while (el && el.parentNode !== view.dom) el = el.parentElement
  if (!el) return -1
  let found = -1
  view.state.doc.forEach((_, offset) => { if (found < 0 && view.nodeDOM(offset) === el) found = offset })
  return found
}
// the top-level block with the caret, or the one selected whole (as after a move or a drag)
const caretBlock = ({ selection }: EditorState) =>
  selection.$from.depth ? selection.$from.before(1) : selection instanceof NodeSelection ? selection.from : -1

/**
 * Moves blocks: commands `moveBlockUp` and `moveBlockDown` (Alt+Shift+↑/↓) move the top-level block with the caret,
 * one undo step each. With `handle`, a button (`data-part="block-handle"`, "Move block") follows the block under the
 * pointer (or, focused, the caret's block): its `data-pos` and `top` say which; dragging it moves the block, and a
 * click or Enter calls `onHandle(pos)` (a block menu of your own).
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export function moveBlocks(options: { handle?: boolean; onHandle?: (pos: number, view: EditorView) => void } = {}): Extension {
  return defineExtension({
    name: 'moveBlocks',
    commands: () => ({ moveBlockUp: () => move(-1), moveBlockDown: () => move(1) }),
    keys: () => ({ 'Alt-Shift-ArrowUp': move(-1), 'Alt-Shift-ArrowDown': move(1) }),
    plugins: () => (options.handle ? [new Plugin({
      view: (view) => {
        const handle = document.createElement('button')
        handle.type = 'button'
        handle.dataset.part = 'block-handle'
        handle.setAttribute('aria-label', 'Move block')
        handle.draggable = true
        const show = (pos: number) => {
          const dom = pos < 0 ? null : (view.nodeDOM(pos) as HTMLElement | null)
          if (!dom) return void delete handle.dataset.pos
          handle.dataset.pos = String(pos)
          handle.style.top = `${dom.offsetTop}px`
        }
        const pos = () => (handle.dataset.pos === undefined ? -1 : Number(handle.dataset.pos))
        const hover = (e: MouseEvent) => { const at = blockAt(view, e.target); if (at >= 0) show(at) }
        view.dom.addEventListener('mousemove', hover)
        // focused by Tab it goes beside the caret's block; a pointer's click focuses it too, but means the block it's beside
        let pointing = false
        handle.addEventListener('pointerdown', () => { pointing = true })
        handle.addEventListener('focus', () => { if (!pointing) show(caretBlock(view.state)); pointing = false })
        handle.addEventListener('click', () => { pointing = false; if (pos() >= 0) options.onHandle?.(pos(), view) })
        handle.addEventListener('dragstart', (e) => {
          const at = pos()
          if (at < 0) return e.preventDefault()
          const selection = NodeSelection.create(view.state.doc, at)
          view.dispatch(view.state.tr.setSelection(selection))
          const slice = selection.content()
          e.dataTransfer?.setData('text/plain', slice.content.textBetween(0, slice.content.size, '\n\n'))
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
          view.dragging = { slice, move: true }
        })
        view.dom.parentElement?.append(handle)
        return {
          // the blocks moved: the handle waits for the pointer (or focus) to say which it is beside
          update: (_, prev) => { if (!prev.doc.eq(view.state.doc)) show(-1) },
          destroy: () => { view.dom.removeEventListener('mousemove', hover); handle.remove() },
        }
      },
    })] : []),
  })
}

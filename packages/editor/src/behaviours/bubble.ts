// The bubble behaviour (#1151): an element floating at the selection (formatting, a link field), shown while
// show(state) holds and the editor, or the bubble itself, has focus. Hidden on Escape until the selection changes, on
// blur, and while the pointer drags a selection. Imports no ProseMirror: it loads with the parts.
import { position } from '@clarusjs/ui-primitives/position.js'
import { effect } from 'clarusjs/runtime'
import type { EditorState } from 'prosemirror-state'
import { editorOf } from '../core/registry.ts'

/** A press on these inside the bubble takes focus (a field); on anything else it keeps the editor's selection. */
const FIELDS = 'input, textarea, select, [contenteditable]'

/**
 * A bubble on `el` for the editor on `options.editor`; returns the dispose. `show` decides when (by default, a
 * selection that isn't empty); it's placed above the selection (below when there's no room) by ui-primitives'
 * `position()`.
 * @example
 * <div [use]="(el) => bubble(el, { editor: field })"><div role="toolbar" …>…</div></div>
 * @see https://clarusjs.com/guide/editor-composer#behaviours
 */
export function bubble(el: HTMLElement, options: { editor: Element; show?: (state: EditorState) => boolean }): () => void {
  const ed = editorOf(options.editor)
  if (!ed) throw new Error('@clarusjs/editor: bubble() needs the element the editor behaviour runs on')
  const { view } = ed
  const show = options.show ?? ((state: EditorState) => !state.selection.empty)
  el.dataset.part ||= 'bubble'
  el.hidden = true

  let focused = view.hasFocus()
  let dragging = false
  let dismissed: string | null = null // the selection Escape hid it for
  let unposition: (() => void) | undefined
  const key = (state: EditorState) => `${state.selection.from}:${state.selection.to}`

  // the selection, as an anchor for position()
  const anchor = {
    getBoundingClientRect() {
      try {
        const { from, to } = view.state.selection
        const a = view.coordsAtPos(from)
        const b = view.coordsAtPos(to)
        const top = Math.min(a.top, b.top)
        const left = Math.min(a.left, b.left)
        return new DOMRect(left, top, Math.max(a.right, b.right) - left, Math.max(a.bottom, b.bottom) - top)
      } catch {
        return view.dom.getBoundingClientRect()
      }
    },
  } as Element

  function update() {
    const state = view.state
    if (dismissed !== null && dismissed !== key(state)) dismissed = null
    const visible = focused && !dragging && dismissed === null && show(state)
    unposition?.()
    unposition = undefined
    el.hidden = !visible
    if (visible) unposition = position(el, anchor, { side: 'top' })
  }

  const stop = effect(() => {
    ed.state.get()
    update()
  })
  const inside = (node: EventTarget | null) => node instanceof Node && (view.dom.contains(node) || el.contains(node))
  const focusin = () => {
    focused = true
    update()
  }
  // focus moving into the bubble (its link field) keeps it; anywhere else hides it
  const focusout = (e: FocusEvent) => {
    if (inside(e.relatedTarget)) return
    focused = false
    update()
  }
  const keydown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || el.hidden) return
    dismissed = key(view.state)
    update()
  }
  const down = () => {
    dragging = true
    update()
  }
  const up = () => {
    if (!dragging) return
    dragging = false
    update()
  }
  const keep = (e: MouseEvent) => { if (!(e.target as Element).closest(FIELDS)) e.preventDefault() }
  view.dom.addEventListener('focusin', focusin)
  view.dom.addEventListener('focusout', focusout)
  el.addEventListener('focusin', focusin)
  el.addEventListener('focusout', focusout)
  view.dom.addEventListener('keydown', keydown)
  el.addEventListener('keydown', keydown)
  view.dom.addEventListener('pointerdown', down)
  document.addEventListener('pointerup', up)
  el.addEventListener('mousedown', keep)

  return () => {
    stop()
    unposition?.()
    view.dom.removeEventListener('focusin', focusin)
    view.dom.removeEventListener('focusout', focusout)
    el.removeEventListener('focusin', focusin)
    el.removeEventListener('focusout', focusout)
    view.dom.removeEventListener('keydown', keydown)
    el.removeEventListener('keydown', keydown)
    view.dom.removeEventListener('pointerdown', down)
    document.removeEventListener('pointerup', up)
    el.removeEventListener('mousedown', keep)
    el.hidden = true
  }
}

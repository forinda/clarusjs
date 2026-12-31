// The toolbar behaviour, for [use] on an element holding buttons: each button's data-command names a command it runs
// on the editor, with data-args (a JSON array) its arguments. aria-pressed follows what's active at the selection, disabled what can't run there; the toolbar is
// one tab stop, with the arrow keys between its buttons (ui-primitives' rovingFocus). It follows the editor through
// subscribe(), so it runs on an editor made without clarusjs too (#2074 P3).
import { rovingFocus } from '@clarusjs/ui-primitives/roving-focus.js'
import { editorFor, type EditorTarget } from './target.ts'
import { linkRange } from '../core/link-range.ts'
import { overflow, TOOLS } from './overflow.ts'

/**
 * What `onLink` gets when the link button or Mod-k asks for an address: the link at the caret (its href and whole
 * range), or the selection with href ''. Its range is kept while your own field has focus: `apply`, `remove` and
 * `cancel` select it again, act, and give the editor its focus back.
 * @see https://clarusjs.com/guide/editor-composer#behaviours
 */
export type LinkRequest = {
  href: string
  from: number
  to: number
  /** The link button pressed; null for Mod-k. */
  button: HTMLElement | null
  /** Links the range to `href`, or gives an existing link a new one; false for an unsafe URL or an empty range. */
  apply(href: string): boolean
  /** Unlinks the range. */
  remove(): void
  /** Selects the range again, unchanged. */
  cancel(): void
}

/**
 * A toolbar for `options.editor` (an editor, or the element the editor behaviour runs on); returns the dispose. The `link` button, and Mod-k when there is one,
 * calls `options.onLink` for your own address field; without it, the browser's prompt asks, or a selected link is
 * unlinked. With `overflow`, the buttons past its width hide, last first, into a More menu (`data-part="tool-more"`
 * and `"tool-menu"`) that runs the same commands with the same state.
 * @example
 * <div aria-label="Formatting" [use]="(el) => toolbar(el, { editor: field })">
 *   <button type="button" data-command="bold" aria-label="Bold">B</button>
 *   <button type="button" data-command="heading" data-args="[2]" aria-label="Heading 2">H2</button>
 * </div>
 * @see https://clarusjs.com/guide/editor-composer#behaviours
 */
export function toolbar(el: HTMLElement, options: { editor: EditorTarget; onLink?: (request: LinkRequest) => void; overflow?: { label?: string } }): () => void {
  const ed = editorFor(options.editor, 'toolbar')
  if (!el.hasAttribute('role')) el.setAttribute('role', 'toolbar')
  // the toolbar's own buttons that show (an overflow menu's items are the menu's)
  const buttons = () => [...el.querySelectorAll<HTMLButtonElement>(`${TOOLS}:not([hidden])`)]
  const stopRoving = rovingFocus(el, { orientation: 'horizontal', items: 'button:not([hidden]):not([role])' })
  /** A button's arguments: data-args as JSON (one value, or an array of them); null when it isn't JSON. */
  const argsOf = (b: HTMLElement): unknown[] | null => {
    if (b.dataset.args === undefined) return []
    try {
      const args: unknown = JSON.parse(b.dataset.args)
      return Array.isArray(args) ? args : [args]
    } catch {
      return null
    }
  }

  const askLink = (button: HTMLElement | null) => {
    if (!options.onLink) {
      // ponytail: the browser's prompt, when the app brings no field of its own
      if (ed.active('link')) ed.run('unlink')
      else {
        const href = prompt('Link address')
        if (href) ed.run('link', href.trim())
      }
      ed.focus()
      return
    }
    const { from, to, empty } = ed.view.state.selection
    const at = linkRange(ed.view.state, from)
    const inLink = at && at.from <= from && to <= at.to
    const range = empty && at ? at : { from, to }
    const select = () => ed.select(range.from, range.to)
    options.onLink({
      href: inLink ? at.href : '', from: range.from, to: range.to, button,
      apply: (href) => (select(), ed.run('link', href.trim())),
      remove: () => { select(); ed.run('unlink') },
      cancel: select,
    })
  }
  const modK = (e: KeyboardEvent) => {
    if (e.key !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || !el.querySelector('button[data-command="link"]')) return
    e.preventDefault()
    askLink(null)
  }
  ed.view.dom.addEventListener('keydown', modK)

  // keep the editor's selection (and focus) while a button is pressed
  const down = (e: MouseEvent) => { if ((e.target as Element).closest('button[data-command]')) e.preventDefault() }
  const click = (e: MouseEvent) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-command]')
    if (!button || !el.contains(button)) return
    const command = button.dataset.command!
    if (command === 'link') return askLink(button)
    const args = argsOf(button)
    if (args) ed.run(command, ...args)
    ed.focus()
  }
  el.addEventListener('mousedown', down)
  el.addEventListener('click', click)

  const sync = () => {
    for (const b of el.querySelectorAll<HTMLButtonElement>('button[data-command]')) {
      const command = b.dataset.command!
      const args = argsOf(b)
      b.setAttribute(b.hasAttribute('role') ? 'aria-checked' : 'aria-pressed', String(!!args && ed.active(command, ...args)))
      // link asks for its address: there whenever the editor is editable
      b.disabled = command === 'link' ? !ed.get().editable : !args || !ed.can(command, ...args)
    }
    // one Tab stop among the enabled buttons (rovingFocus gave none while every tool was disabled)
    const all = buttons()
    if (!all.some((b) => b.tabIndex === 0 && !b.disabled)) {
      const first = all.find((b) => !b.disabled)
      for (const b of all) b.tabIndex = b === first ? 0 : -1
    }
  }
  sync()
  const stop = ed.subscribe(sync)
  const stopOverflow = options.overflow ? overflow(el, options.overflow, sync) : undefined

  return () => {
    stop()
    stopOverflow?.()
    stopRoving()
    el.removeEventListener('mousedown', down)
    el.removeEventListener('click', click)
    ed.view.dom.removeEventListener('keydown', modK)
  }
}

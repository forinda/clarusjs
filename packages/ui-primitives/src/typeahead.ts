// typeahead: typing letters moves to the item that starts with them (a menu, a listbox). Ported from Radix's
// getNextMatch: the search starts after the current item, and a key repeated ("bbb") cycles through the items
// starting with it.
import { disabled, unseen } from './roving-focus.ts'

/** Which items typeahead() searches, by their text. */
export interface TypeaheadOptions {
  /** Which descendants are the items (a selector). Default: menu items and options. */
  items?: string
  /** What to do with the match. Default: focus it. */
  onMatch?: (item: HTMLElement) => void
  /** An item's text to match. Default: its textContent. */
  text?: (item: HTMLElement) => string
  /** The current item, where the search starts (#1261): the highlighted one with rovingFocus's activeDescendant.
   * Default: the focused element. */
  current?: () => Element | null
  /** How long a pause ends the search, in ms. Default 500. */
  timeout?: number
}

/**
 * Typing a character in `el` moves to the next item whose text starts with what was typed since the last pause.
 * @returns Stops it.
 * @example
 * <ul role="listbox" [use]="[(el) => rovingFocus(el, { orientation: 'vertical' }), (el) => typeahead(el)]">…</ul>
 * @see https://clarusjs.com/guide/ui-primitives#typeahead
 */
export function typeahead(el: HTMLElement, options: TypeaheadOptions = {}): () => void {
  const { items = '[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="option"],li', timeout = 500 } = options
  const text = options.text ?? ((item: HTMLElement) => item.textContent?.trim() ?? '')
  const onMatch = options.onMatch ?? ((item: HTMLElement) => item.focus())
  let search = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  const keydown = (event: KeyboardEvent) => {
    const t = event.target as HTMLElement
    // One character (𝒳 is two UTF-16 units, #2045), not one typed in a field inside the list (a filter box)
    if ([...event.key].length !== 1 || event.ctrlKey || event.metaKey || event.altKey || t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
    if (event.key === ' ' && !search) return // a space starts nothing: it activates the item
    clearTimeout(timer)
    timer = setTimeout(() => (search = ''), timeout)
    search += event.key.toLowerCase()
    const list = ([...el.querySelectorAll(items)] as HTMLElement[]).filter((item) => !disabled(item) && !unseen(item, el)) // hidden ones too (#2039)
    const at = (options.current ?? (() => document.activeElement))() as HTMLElement
    const current = list.indexOf(at)
    // "bbb" is "b" pressed three times: cycle through the b's rather than search for "bbb".
    const chars = [...search]
    const repeated = chars.every((ch) => ch === chars[0])
    const query = repeated ? chars[0] : search
    // From the item after the current one (from the current one while still typing a longer search), around.
    const from = repeated || current === -1 ? current + 1 : current
    const order = list.map((_, i) => list[(from + i) % list.length])
    const match = order.find((item) => item && text(item).toLowerCase().startsWith(query as string))
    if (!match) return
    event.preventDefault()
    if (match !== at) onMatch(match)
  }
  el.addEventListener('keydown', keydown)
  return () => {
    clearTimeout(timer)
    el.removeEventListener('keydown', keydown)
  }
}

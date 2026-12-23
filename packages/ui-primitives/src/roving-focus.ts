// rovingFocus: one Tab stop for a group (a toolbar, tabs, a menu, a listbox), arrow keys between its items.
// Ported from Radix's RovingFocusGroup and Base UI's composite: getFocusIntent's key map, RTL, disabled items skipped.

/** Items that can't take focus: disabled, or aria-disabled. */
export const disabled = (el: Element) => el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true'

/** Which items rovingFocus() moves between, and how. */
export interface RovingFocusOptions {
  /** Which descendants are the items (a selector). Default: tabs, menu items, options, buttons. */
  items?: string
  /** Which arrows move. Default 'horizontal'. */
  orientation?: 'horizontal' | 'vertical' | 'both'
  /** From the last item on to the first, and back. Default true. */
  loop?: boolean
  /** aria-disabled items take focus too, so they can be found and their tooltip read (APG toolbars); [disabled] ones
   * still can't. Default false. */
  focusableWhenDisabled?: boolean
  /** Called with the item an arrow key moved to (after focusing it). */
  onMove?: (item: HTMLElement) => void
}

/**
 * One Tab stop for the group `el`: its current item has tabindex 0, the others -1; arrow keys (by orientation, flipped
 * in right-to-left text), Home and End move focus between the enabled items. The current item is the one focused last,
 * else one marked aria-selected, aria-checked, aria-pressed, aria-current or data-highlighted, else the first enabled one,
 * else the first item: a group of aria-disabled items keeps its Tab stop (a [disabled] item can't take focus at all).
 * @returns Stops it.
 * @example
 * <div role="toolbar" [use]="(el) => rovingFocus(el)">…</div>
 * @see https://clarusjs.com/guide/ui-primitives#rovingfocus
 */
export function rovingFocus(el: HTMLElement, options: RovingFocusOptions = {}): () => void {
  const { items = '[role="tab"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="option"],button', orientation = 'horizontal', loop = true, focusableWhenDisabled, onMove } = options
  const all = () => [...el.querySelectorAll(items)] as HTMLElement[]
  const enabled = () => all().filter((item) => !item.hasAttribute('disabled') && (focusableWhenDisabled || !disabled(item)))
  let current: HTMLElement | undefined
  const settle = (to: HTMLElement | undefined) => { current = to; for (const item of all()) item.tabIndex = item === to ? 0 : -1 }
  const marked = () => enabled().find((item) => ['aria-selected', 'aria-checked', 'aria-pressed', 'aria-current', 'data-highlighted'].some((a) => item.hasAttribute(a) && item.getAttribute(a) !== 'false'))
  // Items added or removed (a @for, #844): one tab stop again, the current item kept while it's there and enabled.
  const again = () => settle(enabled().find((item) => item === current) ?? marked() ?? enabled()[0] ?? all()[0])
  again()
  const watch = new MutationObserver(again)
  watch.observe(el, { childList: true, subtree: true })

  const keydown = (event: KeyboardEvent) => {
    const list = enabled()
    const at = list.indexOf(event.target as HTMLElement)
    if (at === -1) return
    const rtl = getComputedStyle(el).direction === 'rtl' || el.closest('[dir]')?.getAttribute('dir') === 'rtl'
    const across = orientation !== 'vertical', down = orientation !== 'horizontal', k = event.key
    let to = -1
    if (k === 'Home') to = 0
    else if (k === 'End') to = list.length - 1
    else if (across && k === (rtl ? 'ArrowLeft' : 'ArrowRight') || down && k === 'ArrowDown') to = loop ? (at + 1) % list.length : Math.min(at + 1, list.length - 1)
    else if (across && k === (rtl ? 'ArrowRight' : 'ArrowLeft') || down && k === 'ArrowUp') to = loop ? (at - 1 + list.length) % list.length : Math.max(at - 1, 0)
    if (to === -1) return
    event.preventDefault()
    const item = list[to]! // at !== -1: the list isn't empty
    settle(item)
    item.focus()
    onMove?.(item)
  }
  const focusin = (event: FocusEvent) => { if (all().includes(event.target as HTMLElement)) settle(event.target as HTMLElement) }
  el.addEventListener('keydown', keydown)
  el.addEventListener('focusin', focusin)
  return () => {
    el.removeEventListener('keydown', keydown)
    el.removeEventListener('focusin', focusin)
    watch.disconnect()
  }
}

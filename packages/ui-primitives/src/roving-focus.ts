// rovingFocus: one Tab stop for a group (a toolbar, tabs, a menu, a listbox), arrow keys between its items.
// Ported from Radix's RovingFocusGroup and Base UI's composite: getFocusIntent's key map, RTL, disabled items skipped.

/** Items that can't take focus: disabled, or aria-disabled. */
export const disabled = (el: Element) => el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true'

/** Items not shown (#2039): [hidden], inside a [hidden] element within `root`, or display: none. Skipped like disabled
 * ones. The group itself hidden (or something around it) hides no item: its current one stays. */
export const unseen = (el: Element, root: Element) => {
  const h = el.closest('[hidden]')
  return h != root && root.contains(h) || getComputedStyle(el).display == 'none'
}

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
  /** Focus stays on `el` (#1261): the current item gets data-highlighted (and an id, if it has none), `el` gets
   * aria-activedescendant, and no tabindex changes. The items are `el`'s, or those of the element its aria-controls
   * names (a combobox's input and its listbox). Nothing is highlighted until a key moves. Default false. */
  activeDescendant?: boolean
  /** Called with the item an arrow key moved to (after focusing or highlighting it). */
  onMove?: (item: HTMLElement) => void
}

let ids = 0

/**
 * One Tab stop for the group `el`: its current item has tabindex 0, the others -1; arrow keys (by orientation, flipped
 * in right-to-left text), Home and End move focus between the enabled, shown items (hidden ones are skipped). The current item is the one focused last,
 * else one marked aria-selected, aria-checked, aria-pressed, aria-current or data-highlighted, else the first enabled one,
 * else the first item: a group of aria-disabled items keeps its Tab stop (a [disabled] item can't take focus at all).
 * @returns Stops it.
 * @example
 * <div role="toolbar" [use]="(el) => rovingFocus(el)">…</div>
 * @see https://clarusjs.com/guide/ui-primitives#rovingfocus
 */
export function rovingFocus(el: HTMLElement, options: RovingFocusOptions = {}): () => void {
  const { items = '[role="tab"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="option"],button', orientation = 'horizontal', loop = true, focusableWhenDisabled, activeDescendant: ad, onMove } = options
  const root = (ad && document.getElementById(el.getAttribute('aria-controls')!)) || el
  const all = () => [...root.querySelectorAll(items)] as HTMLElement[]
  const enabled = () => all().filter((item) => !item.hasAttribute('disabled') && !unseen(item, root) && (focusableWhenDisabled || !disabled(item)))
  let current: HTMLElement | undefined
  const settle = (to: HTMLElement | undefined) => {
    current = to
    for (const item of all()) ad ? item.toggleAttribute('data-highlighted', item === to) : (item.tabIndex = item === to ? 0 : -1)
    if (ad) to ? (el.setAttribute('aria-activedescendant', to.id ||= 'ad' + ++ids), to.scrollIntoView({ block: 'nearest' })) : el.removeAttribute('aria-activedescendant')
  }
  const marked = () => enabled().find((item) => ['aria-selected', 'aria-checked', 'aria-pressed', 'aria-current', 'data-highlighted'].some((a) => item.hasAttribute(a) && item.getAttribute(a) !== 'false'))
  // Items added, removed (a @for, #844), hidden or disabled (#2039): one tab stop again, the current item kept while it's there and enabled.
  // With activeDescendant, the highlight is kept while its item is there, and nothing is highlighted for you.
  // ponytail: the last fallback (every item aria-disabled) is the first item even if hidden; skipping it there costs bytes
  // over roving-focus's budget for a group no one builds. Upgrade: all().find((item) => !unseen(item, root)).
  const again = () => settle(enabled().find((item) => item === current) ?? (ad ? undefined : marked() ?? enabled()[0] ?? all()[0]))
  again()
  const watch = new MutationObserver(again)
  watch.observe(root, { childList: true, subtree: true, attributeFilter: ['hidden', 'disabled'] }) // an item hidden or disabled too (#2039)

  const keydown = (event: KeyboardEvent) => {
    const list = enabled()
    const at = list.indexOf((ad ? current : event.target) as HTMLElement)
    if (ad ? !list.length : at === -1) return
    const rtl = getComputedStyle(el).direction === 'rtl' || el.closest('[dir]')?.getAttribute('dir') === 'rtl'
    const across = orientation !== 'vertical', down = orientation !== 'horizontal', k = event.key
    let to = -1
    if (k === 'Home') to = 0
    else if (k === 'End') to = list.length - 1
    else if (across && k === (rtl ? 'ArrowLeft' : 'ArrowRight') || down && k === 'ArrowDown') to = loop ? (at + 1) % list.length : Math.min(at + 1, list.length - 1)
    else if (across && k === (rtl ? 'ArrowRight' : 'ArrowLeft') || down && k === 'ArrowUp') to = at < 0 ? list.length - 1 : loop ? (at - 1 + list.length) % list.length : Math.max(at - 1, 0)
    if (to === -1) return
    event.preventDefault()
    const item = list[to]! // at !== -1: the list isn't empty
    settle(item)
    if (!ad) item.focus()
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

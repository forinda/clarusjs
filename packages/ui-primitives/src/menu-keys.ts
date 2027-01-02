// A menu's lists (#1241), for menu.tscl and context-menu.tscl: the keys, typeahead and clicks of each list (the menu's
// own and its submenus', not a menu nested in it), and the submenus: → (← right to left) or Enter opens one and focuses
// its first item, ← or Escape closes it and goes back to its trigger, a pointer resting on its trigger opens it.
import { rovingFocus } from './roving-focus.ts'
import { typeahead } from './typeahead.ts'

/** Every kind of menu item, each with `and` (a selector list: no :is(), which happy-dom gets wrong). */
const roles = (and = '') => ['menuitem', 'menuitemcheckbox', 'menuitemradio'].map((r) => `[role="${r}"]${and}`).join(',')
const ROLES = roles()

export interface MenuListsOptions {
  /** Whether a node belongs to this menu (not a menu nested in it). */
  own: (node: Element) => boolean
  /** A plain item was chosen: true closes the menu. */
  onSelect: (item: HTMLElement, event: Event) => boolean
  /** How long a pointer rests on a submenu's trigger before it opens, in ms. */
  hoverDelay?: number
}

/**
 * Wires the menu lists (`[role="menu"]`) inside `el`. The first is the menu's own; the others are its submenus', each
 * opened by the item whose popovertarget names it.
 * @returns Stops it.
 */
export function menuLists(el: HTMLElement, { own, onSelect, hoverDelay = 200 }: MenuListsOptions): () => void {
  const lists = [...el.querySelectorAll<HTMLElement>('[role="menu"]')].filter(own)
  const top = lists[0]
  if (!top) return () => {}
  const listOf = (node: Element) => node.closest<HTMLElement>('[role="menu"]')
  // Each item names its list's menu (data-menu): the parts with a script can't read the menu's context, so they're
  // named here; the list's keys then skip a submenu's items, which name theirs.
  for (const list of lists) {
    const id = list.id.replace(/-list$/, '')
    for (const item of list.querySelectorAll<HTMLElement>(ROLES)) if (listOf(item) === list && !item.dataset['menu']) item.dataset['menu'] = id
  }
  const itemsOf = (list: HTMLElement) => roles(`[data-menu="${CSS.escape(list.id.replace(/-list$/, ''))}"]:not([aria-disabled="true"])`)
  const triggerOf = (list: HTMLElement) => el.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(list.id)}"]`)
  const rtl = (node: Element) => getComputedStyle(node).direction === 'rtl'

  let hovered: HTMLElement | null = null // a submenu opened by the pointer: the focus stays where it is
  let back: Element | null = null // where focus goes when an item is chosen: the trigger, or what had focus on opening
  let timer = 0
  // Where focus was before it opens: read on beforetoggle, as autofocus can move focus in before the toggle event
  // Opening until its toggle event, which moves focus in: a second Enter (or click) on the trigger meanwhile is ignored,
  // not a toggle that closes it again
  let opening = false
  const before = (event: Event) => {
    if ((event as ToggleEvent).newState !== 'open') return
    back = triggerOf(top) ?? document.activeElement
    opening = true
  }
  top.addEventListener('beforetoggle', before)
  const stops: (() => void)[] = [() => top.removeEventListener('beforetoggle', before)]
  for (const list of lists) {
    const items = itemsOf(list)
    const toggle = (event: Event) => {
      const { newState, oldState } = event as ToggleEvent
      if (list === top) opening = false
      if (newState === oldState) return // closed and opened again in one task (a cancelled select): its focus stays
      const open = newState === 'open'
      const trigger = triggerOf(list)
      trigger?.setAttribute('aria-expanded', String(open))
      if (trigger && list !== top) trigger.dataset['state'] = open ? 'open' : 'closed'
      if (open && hovered !== list) list.querySelector<HTMLElement>(items)?.focus()
      if (open) hovered = null
      // A submenu closed with the focus in it, or lost: back to its trigger
      const at = document.activeElement
      if (!open && list !== top && (!at || at === document.body || list.contains(at))) trigger?.focus()
    }
    list.addEventListener('toggle', toggle)
    stops.push(
      () => list.removeEventListener('toggle', toggle),
      rovingFocus(list, { items, orientation: 'vertical' }),
      // A key typed in a submenu is the submenu's: this list's typeahead leaves it alone
      typeahead(list, { items, onMatch: (item) => document.activeElement && listOf(document.activeElement) === list && item.focus() }),
    )
  }
  // An item in one of the lists (not the menu's own trigger, which a menubar gives the menuitem role too)
  const itemOf = (node: EventTarget | null) => {
    const item = node instanceof Element ? node.closest<HTMLElement>(ROLES) : null
    return item && own(item) && listOf(item) && lists.includes(listOf(item)!) ? item : null
  }
  const subOf = (item: Element) => (item.matches('[aria-haspopup="menu"]') ? document.getElementById(item.getAttribute('popovertarget') ?? '') : null)
  const show = (sub: HTMLElement) => { if (!sub.matches(':popover-open')) sub.showPopover() }

  const keydown = (event: KeyboardEvent) => {
    const target = itemOf(event.target)
    if (!target || target !== event.target) return
    const [into, out] = rtl(target) ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft']
    const sub = subOf(target)
    const list = listOf(target)
    if (sub && event.key === into) show(sub)
    else if (event.key === out && list && list !== top && list.matches(':popover-open')) list.hidePopover()
    else return
    event.preventDefault()
  }
  const click = (event: MouseEvent) => {
    const trigger = triggerOf(top)
    // Still open (an opening cancelled sends no toggle event)
    if (opening && trigger?.contains(event.target as Node) && top.matches(':popover-open')) return event.preventDefault()
    const item = itemOf(event.target)
    if (!item || item.getAttribute('aria-disabled') === 'true' || subOf(item)) return
    if (item.getAttribute('role') !== 'menuitem') {
      if (item.hasAttribute('data-close-on-select')) top.hidePopover()
      return
    }
    // Closed before (select) runs (#863): focus is back where it was, so a dialog it opens returns focus there (the
    // browser gives it back only for a popover opened with no other open, so not inside another). Cancelled, it opens
    // again as it was, on the item.
    const open = lists.filter((list) => list.matches(':popover-open'))
    top.hidePopover()
    ;(back as HTMLElement | null)?.focus()
    if (onSelect(item, event)) return
    for (const list of open) list.showPopover()
    item.focus()
  }
  // ponytail: no pointer safe area (a triangle toward the submenu); the delay covers a short diagonal move.
  const over = (event: PointerEvent) => {
    const item = itemOf(event.target)
    if (!item) return
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      const list = listOf(item)
      // The other submenus of its list close; its own opens
      for (const other of lists) {
        const trigger = triggerOf(other)
        if (other !== top && trigger && trigger !== item && listOf(trigger) === list && other.matches(':popover-open')) other.hidePopover()
      }
      const sub = subOf(item)
      if (sub && item.getAttribute('aria-disabled') !== 'true') {
        hovered = sub.matches(':popover-open') ? null : sub
        show(sub)
      }
    }, hoverDelay)
  }
  el.addEventListener('keydown', keydown)
  el.addEventListener('click', click)
  el.addEventListener('pointerover', over)
  return () => {
    clearTimeout(timer)
    el.removeEventListener('keydown', keydown)
    el.removeEventListener('click', click)
    el.removeEventListener('pointerover', over)
    for (const stop of stops) stop()
  }
}

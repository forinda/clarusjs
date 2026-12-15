// A toolbar's overflow (#1150): the buttons past its width hide, last first, and a More button opens a menu of them
// (role="menu", one menuitemcheckbox per hidden button, with the same data-command and data-args, so the toolbar runs
// and updates them as it does its buttons). Widths are measured while shown and kept while hidden.
import { position } from '@clarusjs/ui-primitives/position.js'
import { rovingFocus } from '@clarusjs/ui-primitives/roving-focus.js'

/** The toolbar's own buttons (not the menu's, not More). */
export const TOOLS = 'button[data-command]:not([role])'

/** Wires the overflow on toolbar `el`; `changed` runs after the menu is rebuilt. Returns the dispose. */
export function overflow(el: HTMLElement, options: { label?: string }, changed: () => void): () => void {
  const label = options.label ?? 'More'
  const more = document.createElement('button')
  more.type = 'button'
  more.dataset.part = 'tool-more'
  more.setAttribute('aria-label', label)
  more.setAttribute('aria-haspopup', 'menu')
  more.setAttribute('aria-expanded', 'false')
  more.textContent = '⋯'
  const menu = document.createElement('div')
  menu.setAttribute('role', 'menu')
  menu.setAttribute('aria-label', label)
  menu.dataset.part = 'tool-menu'
  menu.hidden = true
  el.append(more, menu)
  const stopRoving = rovingFocus(menu, { orientation: 'vertical', items: '[role="menuitemcheckbox"]' })

  const widths = new WeakMap<Element, number>()
  const gap = () => parseFloat(getComputedStyle(el).columnGap) || 0
  const width = (b: HTMLElement) => {
    if (!b.hidden) widths.set(b, b.offsetWidth)
    return widths.get(b) ?? 0
  }
  function fit() {
    const tools = [...el.querySelectorAll<HTMLElement>(TOOLS)]
    const sizes = tools.map(width)
    const g = gap()
    const total = (n: number) => sizes.slice(0, n).reduce((a, w) => a + w + g, 0)
    let shown = tools.length
    if (total(shown) - g > el.clientWidth) {
      more.hidden = false
      const room = el.clientWidth - width(more)
      while (shown > 0 && total(shown) > room) shown--
    }
    tools.forEach((b, i) => { b.hidden = i >= shown })
    more.hidden = shown === tools.length
    // a separator goes with the hidden button after it
    for (const s of el.querySelectorAll<HTMLElement>('[role="separator"]')) {
      let next = s.nextElementSibling
      while (next && !next.matches(TOOLS)) next = next.nextElementSibling
      s.hidden = !next || (next as HTMLElement).hidden
    }
    menu.replaceChildren(...tools.slice(shown).map((b) => {
      const item = document.createElement('button')
      item.type = 'button'
      item.setAttribute('role', 'menuitemcheckbox')
      item.dataset.command = b.dataset.command!
      if (b.dataset.args !== undefined) item.dataset.args = b.dataset.args
      item.textContent = b.getAttribute('aria-label') || b.textContent
      return item
    }))
    if (more.hidden) close()
    changed()
  }

  let unposition: (() => void) | undefined
  function open(focus: boolean) {
    menu.hidden = false
    more.setAttribute('aria-expanded', 'true')
    unposition = position(menu, more, { side: 'bottom', align: 'end' })
    if (focus) menu.querySelector<HTMLElement>('[role="menuitemcheckbox"]:not([disabled])')?.focus()
  }
  function close(refocus = false) {
    if (menu.hidden) return
    menu.hidden = true
    more.setAttribute('aria-expanded', 'false')
    unposition?.()
    if (refocus) more.focus()
  }
  const toggle = (e: MouseEvent) => (menu.hidden ? open(e.detail === 0) : close())
  const moreKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      open(true)
    }
  }
  const menuKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault()
      close(e.key === 'Escape')
    }
    e.stopPropagation() // the toolbar's own arrows stay out of the menu
  }
  // a pick closes it (the toolbar, after this, runs the command)
  const picked = (e: MouseEvent) => { if ((e.target as Element).closest('[role="menuitemcheckbox"]')) close() }
  const outside = (e: MouseEvent) => { if (!more.contains(e.target as Node) && !menu.contains(e.target as Node)) close() }
  more.addEventListener('click', toggle)
  more.addEventListener('keydown', moreKey)
  menu.addEventListener('keydown', menuKey)
  menu.addEventListener('click', picked)
  document.addEventListener('mousedown', outside)
  const observer = new ResizeObserver(fit)
  observer.observe(el)
  fit()

  return () => {
    observer.disconnect()
    stopRoving()
    unposition?.()
    document.removeEventListener('mousedown', outside)
    for (const b of el.querySelectorAll<HTMLElement>(`${TOOLS},[role="separator"]`)) b.hidden = false
    more.remove()
    menu.remove()
  }
}

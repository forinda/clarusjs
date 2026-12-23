// Tree (#1218): a file tree, nested navigation or a category picker, with WAI-ARIA's tree keys. Not in the package's
// index: import '@clarusjs/ui-primitives/tree.js'.
//
// The markup is the server's: a role="tree" of role="treeitem"s, a parent's children in a role="group" inside it, its
// aria-expanded saying whether it's open. Without JavaScript every group shows (nothing hides one), so the whole tree
// can be read and its links followed; tree() hides the groups of closed items.
// ponytail: aria-level and the hidden groups are set when it starts; items a @for adds later get them from the server's
// markup (render aria-level, and hidden on a closed item's group). Re-run tree() to set them from the DOM again.

/** What tree() calls when the visitor selects or opens an item. */
export interface TreeOptions {
  /** Enter, Space or a click selects an item (aria-selected on it, false on the others) and calls this. Without it,
   *  nothing is selected, and Enter or Space opens or closes a parent. */
  onSelect?: (item: HTMLElement) => void
  /** A parent opened or closed (aria-expanded), by a key or a click. */
  onToggle?: (item: HTMLElement, open: boolean) => void
}

/**
 * Wires `el`, a `role="tree"`: each item's aria-level, one tab stop (the selected item, else the first), ↓ ↑ Home End
 * through the items in view, → to open an item or go to its first child, ← to close it or go to its parent (mirrored
 * right to left), a letter to the next item starting with it, and Enter, Space or a click to select it. A click on a
 * parent also opens or closes it.
 * @returns Stops it.
 */
export function tree(el: HTMLElement, options: TreeOptions = {}): () => void {
  const { onSelect, onToggle } = options
  const all = () => [...el.querySelectorAll<HTMLElement>('[role="treeitem"]')]
  const shown = () => all().filter((i) => !i.parentElement!.closest('[role="group"][hidden]'))
  const group = (i: HTMLElement) => i.querySelector<HTMLElement>(':scope > [role="group"]')
  const isOpen = (i: HTMLElement) => i.getAttribute('aria-expanded') === 'true'
  const parent = (i: HTMLElement) => { const p = i.parentElement!.closest<HTMLElement>('[role="treeitem"]'); return p && el.contains(p) ? p : null }
  const toggle = (i: HTMLElement, open = !isOpen(i)) => {
    i.setAttribute('aria-expanded', String(open))
    const g = group(i)
    if (g) g.hidden = !open
    onToggle?.(i, open)
  }
  const go = (i?: HTMLElement | null) => {
    if (!i) return
    for (const x of all()) x.tabIndex = x === i ? 0 : -1
    i.focus()
  }
  const select = (i: HTMLElement) => {
    for (const x of all()) x.setAttribute('aria-selected', String(x === i))
    onSelect!(i)
  }
  for (const i of all()) {
    let level = 1
    for (let p = parent(i); p; p = parent(p)) level++
    i.setAttribute('aria-level', String(level))
    if (i.hasAttribute('aria-expanded')) { const g = group(i); if (g) g.hidden = !isOpen(i) }
  }
  const items = shown()
  const first = items.find((i) => i.getAttribute('aria-selected') === 'true') ?? items[0]
  for (const x of all()) x.tabIndex = x === first ? 0 : -1

  const keydown = (event: KeyboardEvent) => {
    const i = (event.target as Element).closest<HTMLElement>('[role="treeitem"]')
    if (!i || event.altKey || event.ctrlKey || event.metaKey) return
    const list = shown(), at = list.indexOf(i), k = event.key
    const rtl = getComputedStyle(el).direction === 'rtl' || el.closest('[dir]')?.getAttribute('dir') === 'rtl'
    const parentItem = i.hasAttribute('aria-expanded')
    if (k === 'ArrowDown') go(list[at + 1])
    else if (k === 'ArrowUp') go(list[at - 1])
    else if (k === 'Home') go(list[0])
    else if (k === 'End') go(list[list.length - 1])
    else if (k === (rtl ? 'ArrowLeft' : 'ArrowRight')) { if (parentItem) isOpen(i) ? go(list[at + 1]) : toggle(i, true) }
    else if (k === (rtl ? 'ArrowRight' : 'ArrowLeft')) parentItem && isOpen(i) ? toggle(i, false) : go(parent(i))
    else if (k === 'Enter' || k === ' ') onSelect ? select(i) : parentItem && toggle(i)
    else if (k.length === 1) {
      const c = k.toLowerCase()
      go([...list.slice(at + 1), ...list.slice(0, at)].find((x) => x.textContent!.trim().toLowerCase().startsWith(c)))
    } else return
    event.preventDefault()
  }
  const click = (event: MouseEvent) => {
    const i = (event.target as Element).closest<HTMLElement>('[role="treeitem"]')
    if (!i || !el.contains(i)) return
    go(i)
    if (onSelect) select(i)
    if (i.hasAttribute('aria-expanded')) toggle(i)
  }
  el.addEventListener('keydown', keydown)
  el.addEventListener('click', click)
  return () => {
    el.removeEventListener('keydown', keydown)
    el.removeEventListener('click', click)
  }
}

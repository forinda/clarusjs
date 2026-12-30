// Drag and drop (#684): items into zones, with the pointer (touch too) and the keyboard, announced as it goes. Pointer
// Events, not HTML drag and drop (no touch, no keyboard). It moves nothing itself: onDrop says where an item went, and
// the app's state (a @for) puts it there. Not in the package's index, to keep that small: import
// '@clarusjs/ui-primitives/drag-drop.js'.

/** How dragDrop() reads the zones and items, and what it calls on a drop. */
export interface DragDropOptions {
  /** The draggable items (a selector). Default '[data-drag]'. */
  items?: string
  /** The drop zones (a selector). Default '[data-drop]'. */
  zones?: string
  /** Whether a zone takes an item. Default: all. */
  accept?: (item: HTMLElement, zone: HTMLElement) => boolean
  /** Where it went: its zone before and after, and its index among the zone's other items. */
  onDrop: (move: { item: HTMLElement; from: HTMLElement; to: HTMLElement; index: number }) => void
  /** Says each step; default: a status region inside `root`. */
  announce?: (message: string) => void
}

/**
 * Items (`[data-drag]`) dragged between zones (`[data-drop]`) inside `root`. The pointer drags after 4 px; the item
 * follows it, the zone under it gets data-over and the item it would land before data-drop-before. On the keyboard:
 * Space or Enter picks the focused item up, ↑ ↓ move its place, ← → the zone, Space drops, Escape or focus leaving the item
 * cancels. A zone's name is its aria-label.
 * @returns Stops it.
 */
export function dragDrop(root: HTMLElement, options: DragDropOptions): () => void {
  const { items = '[data-drag]', zones = '[data-drop]', accept = () => true, onDrop } = options
  let status: HTMLElement | null = null
  const say = options.announce ?? ((m: string) => {
    if (!status) { status = document.createElement('div'); status.setAttribute('role', 'status'); status.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)'; root.append(status) }
    status.textContent = m
  })
  let drag: { item: HTMLElement; from: HTMLElement; to: HTMLElement; index: number } | null = null
  const name = (el: Element) => el.getAttribute('aria-label') ?? el.textContent?.trim() ?? ''
  const others = (zone: Element) => ([...zone.querySelectorAll(items)] as HTMLElement[]).filter((i) => i !== drag?.item)
  /** The zones the dragged item can go: its own, and those that accept it. */
  const open = () => ([...root.querySelectorAll(zones)] as HTMLElement[]).filter((z) => drag && (z === drag.from || accept(drag.item, z)))
  const place = () => (drag ? `${name(drag.to)}, position ${drag.index + 1} of ${others(drag.to).length + 1}` : '')
  const mark = () => {
    for (const el of root.querySelectorAll('[data-over],[data-drop-before]')) el.removeAttribute('data-over'), el.removeAttribute('data-drop-before')
    if (!drag) return
    drag.to.setAttribute('data-over', '')
    others(drag.to)[drag.index]?.setAttribute('data-drop-before', '')
  }
  const start = (item: HTMLElement) => {
    const from = item.closest(zones) as HTMLElement
    drag = { item, from, to: from, index: [...from.querySelectorAll(items)].indexOf(item) }
    item.setAttribute('data-grabbed', '')
    mark()
    say(`Picked up ${name(item)}. Arrow keys move it, Space drops it, Escape cancels. ${place()}`)
  }
  const end = (dropped: boolean) => {
    const d = drag
    if (!d) return
    const at = place()
    drag = null
    mark()
    d.item.removeAttribute('data-grabbed')
    d.item.style.transform = ''
    if (!dropped) return say(`Cancelled. ${name(d.item)} is back where it was.`)
    say(`Dropped ${name(d.item)} in ${at}`)
    onDrop({ item: d.item, from: d.from, to: d.to, index: d.index })
  }
  const itemOf = (event: Event) => (event.target as Element).closest?.(items) as HTMLElement | null

  let x0 = 0, y0 = 0
  let pending: HTMLElement | null = null
  const on: [EventTarget, string, (event: any) => void][] = [
    [root, 'keydown', (event: KeyboardEvent) => {
      const item = itemOf(event), k = event.key
      // the item's own keys: one pressed in a field or a button inside it is that control's
      if (!item || item !== event.target || !root.contains(item)) return
      if (!drag) {
        if (k === ' ' || k === 'Enter') event.preventDefault(), start(item)
        return
      }
      if (k === ' ' || k === 'Enter' || k === 'Escape') return event.preventDefault(), end(k !== 'Escape')
      const list = open(), at = list.indexOf(drag.to)
      if (k === 'ArrowUp' || k === 'ArrowDown') drag.index = Math.max(0, Math.min(others(drag.to).length, drag.index + (k === 'ArrowDown' ? 1 : -1)))
      else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        // Right to left (the nearest dir), the next zone is to the left
        const to = list[at + ((k === 'ArrowRight') === (root.closest('[dir]')?.getAttribute('dir') !== 'rtl') ? 1 : -1)]
        if (!to) return
        drag.to = to
        drag.index = Math.min(drag.index, others(to).length)
      } else return
      event.preventDefault()
      mark()
      say(place())
    }],
    [root, 'pointerdown', (event: PointerEvent) => {
      const item = itemOf(event)
      // a press in a field inside it selects text (and forgets a press never released here); an editable region
      // around the board isn't one
      const field = (event.target as Element).closest('input,textarea,select,[contenteditable]:not([contenteditable=false])')
      if ((pending = item && !drag && !event.button && !(field && item.contains(field)) ? item : null)) x0 = event.clientX, y0 = event.clientY
    }],
    [root, 'pointermove', (event: PointerEvent) => {
      if (pending && !drag && Math.hypot(event.clientX - x0, event.clientY - y0) > 4) pending.setPointerCapture?.(event.pointerId), start(pending)
      if (!drag) return
      drag.item.style.transform = `translate(${event.clientX - x0}px,${event.clientY - y0}px)`
      // What's under the pointer, past the dragged item itself (it follows the pointer, so it's always on top)
      const zone = document.elementsFromPoint(event.clientX, event.clientY).filter((el) => !drag?.item.contains(el)).map((el) => el.closest(zones)).find((z) => z && open().includes(z as HTMLElement))
      if (!zone) return
      drag.to = zone as HTMLElement
      const rest = others(zone), after = rest.findIndex((i) => { const r = i.getBoundingClientRect(); return event.clientY < r.top + r.height / 2 })
      drag.index = after < 0 ? rest.length : after
      mark()
    }],
    [root, 'pointerup', () => { pending = null; end(true) }],
    [root, 'pointercancel', () => { pending = null; end(false) }],
    // Focus leaving the held item (Tab away) cancels (#2042): the keys then belong to wherever it went
    // (from the item or a control inside it), and forgets a pointer press so the next move doesn't start it again
    [root, 'focusout', (event: FocusEvent) => { if (drag?.item.contains(event.target as Node) && !drag.item.contains(event.relatedTarget as Node)) pending = null, end(false) }],
    // Escape anywhere (a field inside the held item too) cancels
    [document, 'keydown', (event: KeyboardEvent) => { if ((pending || drag) && event.key === 'Escape') pending = null, end(false) }],
  ]
  for (const [t, type, fn] of on) t.addEventListener(type, fn)
  return () => {
    end(false) // stopped mid-drag: no marks or transform left (#2042)
    for (const [t, type, fn] of on) t.removeEventListener(type, fn)
    status?.remove()
  }
}

// Virtual list (#687): a long list renders only the rows in view. This works out which rows those are; the app renders
// that slice with @for and pads the list by the space before and after it. Not in the package's index: import
// '@clarusjs/ui-primitives/virtual-list.js'.
import { effect } from 'clarusjs/runtime'

/** The rows to render: from start to end (exclusive), and the px before and after them. */
export type Range = { start: number; end: number; before: number; after: number }

/** The list's length, row size, and what virtualList() calls as the visible range changes. */
export interface VirtualListOptions {
  /** How many rows (read in an effect: a signal read here updates the range). */
  count: () => number
  /** The rows to render, start to end (exclusive), and the px before and after. */
  onRange: (range: Range) => void
  /** A row's height until it's measured, in px. Default 40. */
  size?: number
  /** Rows rendered past each edge. Default 4. */
  overscan?: number
}

/**
 * `viewport` scrolls; inside it, rows carry data-index (their index in the whole list) and are measured as they render,
 * so rows of different heights work. ↑ ↓ PageUp PageDown Home End move focus by row (rows need tabindex="-1"),
 * scrolling the next one into view; a focused row scrolled out of the range hands focus to the viewport.
 * @returns Stops it.
 */
export function virtualList(viewport: HTMLElement, options: VirtualListOptions): () => void {
  const { count, onRange, size = 40, overscan = 4 } = options
  // ponytail: measured sizes are kept by index, so rows inserted above shift them onto other rows until each is measured
  // again; a key per row (options.key) would keep them where they belong.
  const sizes = new Map<number, number>()
  const at = (i: number) => sizes.get(i) ?? size
  // ponytail: sums rows from the top on each update (O(n)); a prefix-sum tree if lists reach hundreds of thousands
  const sum = (a: number, b: number) => { let y = 0; for (let i = a; i < b; i++) y += at(i); return y }
  let n = 0, key = '', focused = -1
  const update = () => {
    const top = viewport.scrollTop, bottom = top + viewport.clientHeight
    let first = 0, y = 0
    while (first < n && y + at(first) <= top) y += at(first++)
    let last = first
    while (last < n && y < bottom) y += at(last++)
    const start = Math.max(0, first - overscan), end = Math.min(n, last + overscan)
    const range = { start, end, before: sum(0, start), after: sum(end, n) }
    const now = Object.values(range).join()
    if (now === key) return
    key = now
    if (focused >= 0 && (focused < start || focused >= end) && viewport.contains(document.activeElement)) viewport.focus({ preventScroll: true })
    // Rows that leave or enter the range are recycled, not removed or added: data-cl-still tells @transition to swap
    // them at once (#912 P6). Taken off a microtask later, so the effects a batch runs once
    // onRange returns see it too, and only if the app hadn't set it itself. The list's own changes in a later task
    // animate; ponytail: one made in the same task as a range change, right after it, swaps at once too.
    const own = viewport.dataset['clStill']
    viewport.dataset['clStill'] = ''
    try { onRange(range) } finally { own ?? queueMicrotask(() => delete viewport.dataset['clStill']) }
    // The rows it renders, measured once they're in
    // and the ones recycled out no longer watched (#2043)
    requestAnimationFrame(() => {
      for (const row of rows) if (!row.isConnected) measure.unobserve(row), rows.delete(row)
      for (const row of viewport.querySelectorAll('[data-index]')) measure.observe(row), rows.add(row)
    })
  }
  const rows = new Set<Element>()
  // The rows' sizes, and the viewport's own (#2043): grown or shrunk, the range follows
  const measure = new ResizeObserver((entries) => {
    for (const e of entries) { const row = e.target as HTMLElement; if (row.dataset['index'] && row.offsetHeight) sizes.set(Number(row.dataset['index']), row.offsetHeight) }
    update()
  })
  measure.observe(viewport)
  const stop = effect(() => { n = count(); update() })
  const STEP = {
    ArrowDown: (i) => i + 1, ArrowUp: (i) => i - 1, PageDown: (i, p) => i + p, PageUp: (i, p) => i - p, Home: () => 0, End: () => n - 1,
  } as Record<string, (i: number, page: number) => number>

  const key_ = (event: KeyboardEvent) => {
    const step = STEP[event.key]
    const t = event.target as HTMLElement
    // the list's or a row's keys: a field (or anything else) inside a row keeps its own (#843)
    if (!step || !n || (t !== viewport && !t.dataset['index'])) return
    event.preventDefault()
    const i = Math.max(0, Math.min(n - 1, step(t.dataset['index'] ? Number(t.dataset['index']) : focused, Math.max(1, Math.floor(viewport.clientHeight / size)))))
    const y = sum(0, i)
    if (y < viewport.scrollTop) viewport.scrollTop = y
    else if (y + at(i) > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = y + at(i) - viewport.clientHeight
    focused = i
    update()
    requestAnimationFrame(() => (viewport.querySelector(`[data-index="${i}"]`) as HTMLElement | null)?.focus())
  }
  const focusin = (event: FocusEvent) => {
    const row = (event.target as Element).closest('[data-index]') as HTMLElement | null
    if (row) focused = Number(row.dataset['index'])
  }
  const on: [string, (event: any) => void][] = [['scroll', update], ['keydown', key_], ['focusin', focusin]]
  for (const [type, fn] of on) viewport.addEventListener(type, fn)
  return () => {
    stop(); measure.disconnect()
    for (const [type, fn] of on) viewport.removeEventListener(type, fn)
  }
}

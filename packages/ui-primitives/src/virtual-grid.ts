// Virtual grid (#688): a big table or spreadsheet renders only the cells in view, rows and columns. Like
// virtual-list.js, it works out which ones and the app renders them; rows have one height and columns their widths
// (measured rows are VirtualList's). The keyboard is WAI-ARIA's grid. Not in the package's index: import
// '@clarusjs/ui-primitives/virtual-grid.js'.
import { effect } from 'clarusjs/runtime'

/** A span of rows or columns to render: from start to end (exclusive), and the px before and after it. */
export type Span = { start: number; end: number; before: number; after: number }
/** The rows and columns to render, as virtualGrid() reports them. */
export type GridRange = { rows: Span; cols: Span }

/** The grid's size, cell sizes, and what virtualGrid() calls as the visible range changes. */
export interface VirtualGridOptions {
  /** How many rows (a signal read here updates the range). */
  rows: () => number
  /** How many columns. */
  cols: number
  /** The rows and columns to render, and the px before and after each. */
  onRange: (range: GridRange) => void
  /** A row's height in px. Default 36. */
  rowSize?: number
  /** A column's width in px, or each column's. Default 120. */
  colSize?: number | number[]
  /** Rows and columns rendered past each edge. Default 2. */
  overscan?: number
  /** The px a sticky header covers at the top, kept clear when scrolling a cell into view. */
  stickyTop?: number
}

/**
 * The cells from `start` to `end` (exclusive) of a run of `n` whose i-th starts at `off(i)`, in view from `from` for
 * `length` px; searching from `first`.
 */
function span(off: (i: number) => number, n: number, from: number, length: number, overscan: number, first: number): Span {
  first = Math.min(n, first)
  while (first < n && off(first + 1) <= from) first++
  let last = first
  while (last < n && off(last) < from + length) last++
  const start = Math.max(0, first - overscan), end = Math.min(n, last + overscan)
  return { start, end, before: off(start), after: off(n) - off(end) }
}

/**
 * `viewport` scrolls; cells inside it carry data-row and data-col (their place in the whole grid). ←→↑↓ move focus by
 * cell (← → swapped right to left, by the nearest dir), Home and End to the row's ends (with Ctrl, the grid's corners), PageUp and PageDown by a screen of rows.
 * Cells need tabindex="-1" and the viewport tabindex="0": focus on it goes to the current cell, one Tab stop.
 * @returns Stops it.
 */
export function virtualGrid(viewport: HTMLElement, options: VirtualGridOptions): () => void {
  const { rows, cols, onRange, rowSize = 36, colSize = 120, overscan = 2, stickyTop = 0 } = options
  let n = 0, key = '', row = 0, col = 0
  // Right to left (the nearest dir), columns run leftward: scrollLeft counts down from 0, and ← is the next column
  const sign = () => ((viewport.closest('[dir]') as HTMLElement | null)?.dir === 'rtl' ? -1 : 1)
  const left = () => Math.abs(viewport.scrollLeft)
  const height = () => viewport.clientHeight - stickyTop
  const y = (i: number) => i * rowSize
  // ponytail: per-column widths are summed from the first (O(columns²) per update); fine for hundreds of columns
  const x = (i: number) => { if (typeof colSize === 'number') return i * colSize; let w = 0; for (let k = 0; k < i; k++) w += colSize[k] ?? 0; return w }
  const update = () => {
    const range = {
      rows: span(y, n, viewport.scrollTop, height(), overscan, Math.floor(viewport.scrollTop / rowSize)),
      cols: span(x, cols, left(), viewport.clientWidth, overscan, 0),
    }
    const now = JSON.stringify(range)
    if (now === key) return
    key = now
    // Recycled cells, not added or removed: data-cl-still tells @transition to swap them at once (#912 P6), as the
    // list does (taken off a microtask later, only if the app hadn't set it)
    const own = viewport.dataset['clStill']
    viewport.dataset['clStill'] = ''
    try { onRange(range) } finally { own ?? queueMicrotask(() => delete viewport.dataset['clStill']) }
  }
  const cell = () => viewport.querySelector(`[data-row="${row}"][data-col="${col}"]`) as HTMLElement | null
  /** The scroll that shows a..b in a view of `length` px from `from`. */
  const into = (a: number, b: number, from: number, length: number) => (a < from ? a : b > from + length ? b - length : from)
  const show = () => {
    viewport.scrollTop = into(y(row), y(row + 1), viewport.scrollTop, height())
    viewport.scrollLeft = sign() * into(x(col), x(col + 1), left(), viewport.clientWidth)
    update()
    requestAnimationFrame(() => cell()?.focus())
  }
  // Fewer rows (filtered): the current cell is one that exists, so Tab into the grid reaches it (#2043)
  const stop = effect(() => { n = rows(); row = Math.max(0, Math.min(n - 1, row)); update() })
  // The viewport grown or shrunk: the range follows (#2043); with a cell focused, scrolled first so that cell stays in
  // it and keeps focus (#2043 review). Not on scroll: scrolling away from the focused cell is the reader's to do.
  const resized = new ResizeObserver(() => (viewport.contains(document.activeElement) && document.activeElement != viewport ? show() : update()))
  resized.observe(viewport)
  const KEYS: Record<string, (ctrl: boolean, page: number) => void> = {
    ArrowDown: () => row++, ArrowUp: () => row--, ArrowRight: () => { col += sign() }, ArrowLeft: () => { col -= sign() },
    PageDown: (_, p) => { row += p }, PageUp: (_, p) => { row -= p },
    Home: (ctrl) => { col = 0; if (ctrl) row = 0 }, End: (ctrl) => { col = cols - 1; if (ctrl) row = n - 1 },
  }
  const on: [string, (event: any) => void][] = [
    ['scroll', update],
    ['keydown', (event: KeyboardEvent) => {
      const move = KEYS[event.key]
      const t = event.target as HTMLElement
      // the grid's or a cell's keys: a field (or anything else) inside a cell keeps its own (#843)
      if (!move || !n || (t !== viewport && !t.dataset['row'])) return
      event.preventDefault()
      move(event.ctrlKey, Math.max(1, Math.floor(height() / rowSize)))
      row = Math.max(0, Math.min(n - 1, row)); col = Math.max(0, Math.min(cols - 1, col))
      show()
    }],
    ['focusin', (event: FocusEvent) => {
      const t = event.target as HTMLElement
      if (t === viewport) show() // Tab into the grid: to its current cell
      else if (t.dataset['row']) { row = Number(t.dataset['row']); col = Number(t.dataset['col']) }
    }],
  ]
  for (const [type, fn] of on) viewport.addEventListener(type, fn)
  return () => { stop(); resized.disconnect(); for (const [type, fn] of on) viewport.removeEventListener(type, fn) }
}

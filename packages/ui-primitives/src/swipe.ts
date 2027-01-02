// Swipe (#686): an element dragged along one axis by the pointer or a finger; released far enough (or fast), it's
// swiped. Dismiss a toast, reveal a row's actions, drag a sheet closed. A gesture is only a shortcut (WCAG 2.5.1):
// whatever a swipe does, a button or key must do too. Not in the package's index: import
// '@clarusjs/ui-primitives/swipe.js'.

/** Which way a swipe went. */
export type Direction = 'left' | 'right' | 'up' | 'down'

/** What swipe() calls once a swipe passes its threshold, and on which axis. */
export interface SwipeOptions {
  /** Swiped: close it, remove it, mark it open. */
  onSwipe: (direction: Direction) => void
  /** Default 'x'. */
  axis?: 'x' | 'y'
  /** The ways it moves; default both ways along the axis. */
  directions?: Direction[]
  /** How far, as a share of its size, counts as a swipe. Default 0.4. */
  threshold?: number
}

/**
 * `el` follows the pointer along `axis` (data-swipe = the axis, data-swiping while it moves) and, let go past the
 * threshold or faster than 0.5 px/ms, calls onSwipe; then it goes back to its place (the transform is cleared), so
 * onSwipe decides where it ends up. Presses on buttons, links and fields stay clicks.
 * @returns Stops it.
 */
export function swipe(el: HTMLElement, options: SwipeOptions): () => void {
  const { onSwipe, axis = 'x', threshold = 0.4 } = options
  const x = axis === 'x'
  const ways = options.directions ?? (x ? ['left', 'right'] : ['up', 'down'])
  const way = (d: number) => (x ? (d > 0 ? 'right' : 'left') : d > 0 ? 'down' : 'up') as Direction
  let start: number | null = null
  let t0 = 0, d = 0
  const at = (event: PointerEvent) => (x ? event.clientX : event.clientY)
  el.dataset['swipe'] = axis
  const on: [string, (event: any) => void][] = [
    ['pointerdown', (event: PointerEvent) => {
      if (event.button || (event.target as Element).closest('button, a, input, select, textarea, label')) return
      start = at(event); t0 = event.timeStamp; d = 0
    }],
    ['pointermove', (event: PointerEvent) => {
      if (start === null) return
      const v = at(event) - start
      d = v && ways.includes(way(v)) ? v : 0
      if (!el.hasAttribute('data-swiping')) {
        if (Math.abs(d) < 4) return
        el.setPointerCapture?.(event.pointerId)
        el.setAttribute('data-swiping', '')
      }
      el.style.transform = d ? `translate${x ? 'X' : 'Y'}(${d}px)` : ''
    }],
    ['pointerup', (event: PointerEvent) => {
      if (start === null) return
      start = null
      const moved = el.hasAttribute('data-swiping')
      el.removeAttribute('data-swiping')
      const far = Math.abs(d) > (x ? el.offsetWidth : el.offsetHeight) * threshold
      const fast = Math.abs(d) / Math.max(1, event.timeStamp - t0) > 0.5
      if (moved && d && (far || fast)) onSwipe(way(d))
      el.style.transform = ''
    }],
    ['pointercancel', () => { start = null; el.removeAttribute('data-swiping'); el.style.transform = '' }],
  ]
  for (const [type, fn] of on) el.addEventListener(type, fn)
  return () => { for (const [type, fn] of on) el.removeEventListener(type, fn) }
}

/** The way each side's sheet is dragged closed. */
const AWAY = { left: 'left', right: 'right', top: 'up', bottom: 'down' } as const

/**
 * A sheet (a dialog with data-side) dragged toward its side closes. Escape and its close button still do.
 * @returns Stops it.
 */
export function swipeToClose(dialog: HTMLDialogElement): () => void {
  const side = (dialog.dataset['side'] ?? 'right') as keyof typeof AWAY
  const away = AWAY[side] ?? 'right'
  return swipe(dialog, { axis: side === 'top' || side === 'bottom' ? 'y' : 'x', directions: [away], onSwipe: () => dialog.close() })
}

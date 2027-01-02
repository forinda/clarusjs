// position: place a floating element (a popover, a menu, a tooltip) next to its anchor, inside the window or a boundary. Sets Base
// UI's data-side and data-align and CSS variables for styling: --anchor-width, --anchor-height, --available-width,
// --available-height, --transform-origin.
// ponytail: JavaScript always; CSS anchor positioning (position-anchor, position-try) where supported would need none.
// Add it when a part can say all it needs in CSS.

/** Where position() places the floating element, relative to its anchor. */
export interface PositionOptions {
  /** Which side of the anchor. Default 'bottom'. */
  side?: 'top' | 'bottom' | 'left' | 'right'
  /** Along that side. Default 'center'. */
  align?: 'start' | 'center' | 'end'
  /** Gap from the anchor, in px. Default 4. */
  offset?: number
  /** The other side when there's no room on this one. Default true. */
  flip?: boolean
  /** What to flip and clamp within: an element (a scrolling panel, a dialog) or a function giving its rect. Default the window. */
  boundary?: Element | (() => DOMRect)
  /** A gap kept from the boundary's edges, in px. Default 0. */
  padding?: number
}

/**
 * Position `floating` (fixed) by `anchor`, now and on scroll and resize.
 * @returns Stops following.
 * @example
 * @if (open) { <div [use]="(el) => position(el, trigger)">…</div> }
 * @see https://clarusjs.com/guide/ui-primitives#position
 */
export function position(floating: HTMLElement, anchor: Element, options: PositionOptions = {}): () => void {
  const { align = 'center', offset = 4, flip = true, boundary, padding: p = 0 } = options
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const
  const place = () => {
    const a = anchor.getBoundingClientRect()
    const f = floating.getBoundingClientRect()
    const b = typeof boundary === 'function' ? boundary() : boundary?.getBoundingClientRect() ?? { top: 0, left: 0, right: innerWidth, bottom: innerHeight }
    // The boundary's edges inside its padding
    const t = b.top + p, l = b.left + p, r = b.right - p, d = b.bottom - p
    const vw = r - l
    const vh = d - t
    const room = { top: a.top - t - offset, bottom: d - a.bottom - offset, left: a.left - l - offset, right: r - a.right - offset }
    let side = options.side ?? 'bottom'
    const size = side === 'top' || side === 'bottom' ? f.height : f.width
    if (flip && room[side] < size && room[opposite[side]] > room[side]) side = opposite[side]
    const vertical = side === 'top' || side === 'bottom'
    const along = (at: string, start = 0, length = 0, own = 0) => (at === 'start' ? start : at === 'end' ? start + length - own : start + (length - own) / 2)
    // Along a top or bottom side, start is the line's start: the right edge right to left (the nearest dir)
    const rtl = (floating.closest('[dir]') as HTMLElement | null)?.dir === 'rtl'
    const x = rtl && align !== 'center' ? (align === 'start' ? 'end' : 'start') : align
    const top = side === 'bottom' ? a.bottom + offset : side === 'top' ? a.top - offset - f.height : along(align, a.top, a.height, f.height)
    const left = side === 'right' ? a.right + offset : side === 'left' ? a.left - offset - f.width : along(x, a.left, a.width, f.width)
    const s = floating.style
    s.position = 'fixed'
    s.top = `${Math.round(top)}px`
    // ponytail: clamped across a top or bottom side only (left), as before; a left or right side's top isn't
    s.left = `${Math.round(Math.min(Math.max(left, l), Math.max(r - f.width, l)))}px`
    floating.dataset['side'] = side
    floating.dataset['align'] = align
    s.setProperty('--anchor-width', `${a.width}px`)
    s.setProperty('--anchor-height', `${a.height}px`)
    s.setProperty('--available-height', `${Math.max(vertical ? room[side] : vh, 0)}px`)
    s.setProperty('--available-width', `${Math.max(vertical ? vw : room[side], 0)}px`)
    s.setProperty('--transform-origin', vertical ? `${x === 'start' ? 'left' : x === 'end' ? 'right' : 'center'} ${opposite[side]}` : `${opposite[side]} center`)
  }
  place()
  const options_ = { passive: true, capture: true }
  window.addEventListener('scroll', place, options_)
  window.addEventListener('resize', place, options_)
  // Its size or the anchor's changing (content that grows after opening) places it again (#2044), as Floating UI's
  // autoUpdate does. ponytail: position: fixed is off under a transformed ancestor (its containing block); the upgrade
  // is offsetting by that ancestor's box.
  const resized = new ResizeObserver(() => place())
  resized.observe(floating)
  if (anchor instanceof Element) resized.observe(anchor) // not a virtual anchor (the caret: an object with getBoundingClientRect)
  return () => {
    resized.disconnect()
    window.removeEventListener('scroll', place, options_)
    window.removeEventListener('resize', place, options_)
  }
}

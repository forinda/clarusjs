// tooltipTrigger (#1256): any element described by its <tooltip>, and its anchor. The <tooltip-trigger> part's
// behaviour, for an element the part can't be: a link, a submit button, a focusable wrapper around a disabled button.

/** Which tooltip describes the element, and after how long hovering shows it. */
export interface TooltipTriggerOptions {
  /** The id of the tooltip it describes. */
  target: string
  /** How long the pointer rests on the element before the tooltip shows, in ms. Default 300. */
  delay?: number
}

/**
 * Describes `el` by the tooltip `target` (aria-describedby) and anchors it there. Where the browser has interest invokers
 * (interestfor, on a button or link) the browser shows and hides it; elsewhere this does: on hover (after `delay`) and
 * focus, kept open while the pointer is on the tooltip, closed on Escape, blur or leaving.
 * @returns Stops it.
 * @example
 * <span tabindex="0" [use]="(el) => tooltipTrigger(el, { target: 'why' })"><button type="submit" disabled>Publish</button></span>
 * @see https://clarusjs.com/guide/ui-primitives#tooltiptrigger
 */
export function tooltipTrigger(el: HTMLElement, { target, delay = 300 }: TooltipTriggerOptions): () => void {
  el.setAttribute('aria-describedby', target)
  el.style.setProperty('anchor-name', '--' + target)
  if ('interestForElement' in el && el.hasAttribute('interestfor')) return () => {} // the browser does it
  const tip = () => document.getElementById(target)
  let timer: ReturnType<typeof setTimeout> | undefined
  const later = (fn: () => void, ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(fn, ms)
  }
  const open = () => {
    const t = tip()
    if (t && !t.matches(':popover-open')) t.showPopover()
  }
  const close = () => {
    clearTimeout(timer)
    const t = tip()
    if (t?.matches(':popover-open')) t.hidePopover()
  }
  const enter = () => later(open, delay)
  // Focus keeps it open: leaving with the pointer closes it only when the element isn't focused.
  const leave = () => document.activeElement === el || later(close, 100)
  const key = (event: Event) => {
    if ((event as KeyboardEvent).key === 'Escape') close()
  }
  const stay = () => clearTimeout(timer)
  const t = tip()
  const on: [HTMLElement | null, string, EventListener][] = [
    [el, 'pointerenter', enter],
    [el, 'pointerleave', leave],
    [el, 'focus', open],
    [el, 'blur', close],
    [el, 'keydown', key],
    [t, 'pointerenter', stay],
    [t, 'pointerleave', leave],
  ]
  for (const [node, type, fn] of on) node?.addEventListener(type, fn)
  return () => {
    clearTimeout(timer)
    for (const [node, type, fn] of on) node?.removeEventListener(type, fn)
  }
}

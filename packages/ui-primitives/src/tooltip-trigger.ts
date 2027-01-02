// tooltipTrigger (#1256): any element described by its <tooltip>, and its anchor. The <tooltip-trigger> part's
// behaviour, for an element the part can't be: a link, a submit button, a focusable wrapper around a disabled button.

// A toolbar's tooltips (#1255): in an element with data-tooltip-group (its value the skip delay, default 300 ms), a
// trigger shows its tooltip at once while another of the group's is open, or until the skip delay passes after one closed.
// ponytail: where the browser has interestfor it shows tooltips itself, with its own delay: a group changes nothing there.
const groups = new WeakMap<Element, { tips: Set<HTMLElement>; until: number }>()

/** Which tooltip describes the element, and after how long hovering shows it. */
export interface TooltipTriggerOptions {
  /** The id of the tooltip it describes: read each time it shows (a getter keeps it live). */
  target: string
  /** How long the pointer rests on the element before the tooltip shows, in ms. Default 300. */
  delay?: number
}

/**
 * Describes `el` by the tooltip `target` (aria-describedby) and anchors it there. Where the browser has interest invokers
 * (interestfor, on a button or link) the browser shows and hides it; elsewhere this does: on hover (after `delay`) and
 * focus, kept open while the pointer is on the tooltip, closed on Escape (wherever focus is), blur or leaving, and when it stops.
 * @returns Stops it.
 * @example
 * <span tabindex="0" [use]="(el) => tooltipTrigger(el, { target: 'why' })"><button type="submit" disabled>Publish</button></span>
 * @see https://clarusjs.com/guide/ui-primitives#tooltiptrigger
 */
export function tooltipTrigger(el: HTMLElement, options: TooltipTriggerOptions): () => void {
  const delay = options.delay ?? 300
  el.setAttribute('aria-describedby', options.target)
  el.style.setProperty('anchor-name', '--' + options.target)
  if ('interestForElement' in el && el.hasAttribute('interestfor')) return () => {} // the browser does it
  let timer: ReturnType<typeof setTimeout> | undefined
  const group = el.closest<HTMLElement>('[data-tooltip-group]')
  const g = group && (groups.get(group) ?? groups.set(group, { tips: new Set(), until: 0 }).get(group)!)
  let shown: HTMLElement | null = null // the tooltip it opened: the one to close, if the target changed since
  const tips = new Set<HTMLElement>() // the tooltips it has shown, each listened to while the pointer is on it
  const later = (fn: () => void, ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(fn, ms)
  }
  const open = () => {
    clearTimeout(timer) // a close still waiting (the pointer left, then focus came) is no longer wanted
    const t = (shown = document.getElementById(options.target))
    if (t && !tips.has(t)) {
      tips.add(t)
      t.addEventListener('pointerenter', stay)
      t.addEventListener('pointerleave', leave)
    }
    if (t && !t.matches(':popover-open')) t.showPopover()
    if (t) g?.tips.add(t)
  }
  const close = () => {
    clearTimeout(timer)
    if (!shown?.matches(':popover-open')) return
    shown.hidePopover()
    shown = null // closed: shown again by another trigger of it, it's that one's to close (#2040 review)
    if (g) g.until = Date.now() + (Number(group!.dataset['tooltipGroup']) || 300)
  }
  // Warm: one of the group's tooltips open, or one closed less than the skip delay ago
  const enter = () => later(open, g && (g.until > Date.now() || [...g.tips].some((t) => t.matches(':popover-open'))) ? 0 : delay)
  // Focus keeps it open: leaving with the pointer closes it only when the element isn't focused.
  const leave = () => document.activeElement === el || later(close, 100)
  const key = (event: Event) => {
    if ((event as KeyboardEvent).key === 'Escape') close()
  }
  function stay() { clearTimeout(timer) }
  const on: [HTMLElement, string, EventListener][] = [
    [el, 'pointerenter', enter],
    [el, 'pointerleave', leave],
    [el, 'focus', open],
    [el, 'blur', close],
    [document as unknown as HTMLElement, 'keydown', key], // Escape wherever focus is: a hover tooltip too (#2040, WCAG 1.4.13)
  ]
  for (const [node, type, fn] of on) node.addEventListener(type, fn)
  return () => {
    close() // removed while open (an @if): hidden, not left on screen (#2040)
    for (const [node, type, fn] of on) node.removeEventListener(type, fn)
    for (const t of tips) { t.removeEventListener('pointerenter', stay); t.removeEventListener('pointerleave', leave); g?.tips.delete(t) }
  }
}

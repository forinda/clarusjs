// enter and exit: Base UI's state attributes for CSS transitions. data-open / data-closed say the state;
// data-starting-style is there for the first frame of opening, so a transition from it runs; data-ending-style while
// closing, until the element's animations finish. Style them:
//   .popup { transition: opacity 150ms } .popup[data-starting-style], .popup[data-ending-style] { opacity: 0 }

const frame = () => new Promise((done) => requestAnimationFrame(() => done(undefined)))
// The latest enter or exit of each element: an exit that an enter overtook doesn't finish the close (#910).
const latest = new WeakMap<Element, object>()

/**
 * Mark `el` open, with data-starting-style for its first frame so CSS transitions run from there. An element rendered
 * open on the server doesn't need it (nothing to animate in).
 * @returns When the starting style is gone.
 * @example
 * @if (open) { <div class="popup" [use]="enter">…</div> }
 * @see https://clarusjs.com/guide/ui-primitives#enter-and-exit
 */
export async function enter(el: HTMLElement): Promise<void> {
  latest.set(el, {})
  el.removeAttribute('data-closed')
  el.removeAttribute('data-ending-style')
  el.setAttribute('data-open', '')
  el.setAttribute('data-starting-style', '')
  await frame()
  await frame() // the start has been styled: now transition from it
  el.removeAttribute('data-starting-style')
}

/**
 * Mark `el` closing: data-closed and data-ending-style, until its and its children's animations and transitions finish
 * (an infinite one, a spinner, isn't waited for).
 * @returns `true` once closed: remove or hide it then. `false` when enter() or another exit() came meanwhile: leave it.
 * @example
 * if (await exit(el)) el.hidden = true
 * @see https://clarusjs.com/guide/ui-primitives#enter-and-exit
 */
export async function exit(el: HTMLElement): Promise<boolean> {
  const me = {}
  latest.set(el, me)
  el.removeAttribute('data-open')
  el.setAttribute('data-closed', '')
  el.setAttribute('data-ending-style', '')
  await frame() // the ending style applies, and its transitions start
  await Promise.allSettled((el.getAnimations?.({ subtree: true }) ?? []).filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished))
  if (latest.get(el) !== me) return false
  el.removeAttribute('data-ending-style')
  return true
}

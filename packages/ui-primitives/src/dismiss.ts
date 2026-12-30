// dismiss: close a layer (a popover, a menu, a dialog without <dialog>) on Escape or a press outside it. Layers stack:
// Escape closes the topmost only, and a press inside a later layer isn't outside an earlier one (Radix's
// DismissableLayer). A cancelable cl:dismiss event on the layer goes first, so a page can keep it open. Opt-in
// (#1240), focus moving outside closes a non-modal layer too (Tab past it); a modal one keeps focus in and never needs it.

/** the open layers, oldest first */
const layers: HTMLElement[] = []

type Reason = 'escape-key' | 'outside-press' | 'focus-outside'

/** What dismiss() calls, and what isn't outside the layer. */
export interface DismissOptions {
  /** Close it. */
  onDismiss: (reason: Reason, event: Event) => void
  /** Elements whose presses (and focus) aren't outside (its trigger). */
  exclude?: () => (Element | null | undefined)[]
  /** Close it, reason 'focus-outside', when focus moves outside it too: true, or a function of the element focused
   * that says whether to. For non-modal layers (a popover); off by default. */
  focusOutside?: boolean | ((next: Element) => boolean)
}

/**
 * Calls `onDismiss` when Escape is pressed while `el` is the topmost layer (one nothing inside handled first), or when a pointer goes down outside it
 * (and outside the layers opened after it, and `exclude()`); with `focusOutside`, also when focus moves there. Before that, `el` gets a cancelable `cl:dismiss`
 * event (`detail.reason`); preventDefault() keeps it open.
 * @returns Stops it (when the layer closes).
 * @example
 * @if (open) { <div [use]="(el) => dismiss(el, { onDismiss: () => (open = false) })">…</div> }
 * @see https://clarusjs.com/guide/ui-primitives#dismiss
 */
export function dismiss(el: HTMLElement, options: DismissOptions): () => void {
  layers.push(el)
  const close = (reason: Reason, event: Event) => {
    if (el.dispatchEvent(new CustomEvent('cl:dismiss', { detail: { reason }, cancelable: true }))) options.onDismiss(reason, event)
  }
  const keydown = (event: KeyboardEvent) => {
    // Not one a control inside handled (a combobox closing its list) or an IME's, cancelling its composition (#2041)
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || layers.at(-1) !== el) return
    close('escape-key', event)
  }
  const outside = (target: Node) => ![...layers.slice(layers.indexOf(el)), ...(options.exclude?.() ?? [])].some((x) => x?.contains(target))
  // What a press outside hit: the focus that press moves isn't a second dismissal.
  let pressed: Node | null = null
  const pointerdown = (event: PointerEvent) => {
    pressed = event.target as Node
    if (outside(pressed)) close('outside-press', event)
  }
  const focusin = (event: FocusEvent) => {
    const next = event.target as Element, on = options.focusOutside
    if (next.contains(pressed)) pressed = null
    else if (on && outside(next) && (on === true || on(next))) close('focus-outside', event)
  }
  document.addEventListener('keydown', keydown)
  document.addEventListener('pointerdown', pointerdown, true)
  document.addEventListener('focusin', focusin)
  return () => {
    const at = layers.indexOf(el)
    if (at > -1) layers.splice(at, 1) // stopped twice: the second time removes no other layer (#2041)
    document.removeEventListener('keydown', keydown)
    document.removeEventListener('pointerdown', pointerdown, true)
    document.removeEventListener('focusin', focusin)
  }
}

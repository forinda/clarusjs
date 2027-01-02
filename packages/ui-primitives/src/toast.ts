// Toasts: short messages any island can send with toast('Saved'); <ui-toast-region> (once, in the layout) shows them.
// The list lives on globalThis, so every island's copy of this module shares it however the bundle is split. A named
// toaster (#1257), createToaster('panel'), is a queue of its own, shown by <toast-region toaster="panel">.

/** A button in a toast. */
export interface ToastAction {
  /** The button's text. */
  label: string
  /** Runs when it's pressed; the toast is dismissed after. */
  onClick: () => void
}
/** A toast's kind. */
export type ToastType = 'success' | 'error' | 'info' | 'warning' | 'loading'
/** What toast() and updateToast() take besides the message. */
export interface ToastOptions {
  action?: ToastAction
  /** Milliseconds shown; default 5000, Infinity with an action or while loading. */
  duration?: number
  type?: ToastType
  icon?: boolean
}
/** A toast in the queue, as toasts() returns it. */
export interface Toast {
  /** Its number, unique in the queue: dismissToast(id). */
  id: number
  /** The text shown (as text, never markup). */
  message: string
  /** A button in the toast; a toast with one stays until dismissed. */
  action?: ToastAction
  /** Milliseconds shown (paused while hovered or focused); Infinity: until dismissed. */
  duration: number
  /** Its kind: styled by data-type, with an icon and the kind in words. 'loading' never times out (#1257). */
  type?: ToastType
  /** false: no icon. */
  icon?: boolean
}
// own: the toasts given a duration (#2046 review): kept by updates, whatever its value
type Store = { items: Toast[], listeners: Set<() => void>, next: number, own?: Set<number> }
const g = globalThis as { __clToasts?: Store, __clToasters?: Record<string, Store> }
const make = (): Store => ({ items: [], listeners: new Set(), next: 1 })
// How long a toast stays when nothing says: until dismissed with an action or while loading, else 5 s
const lasts = (t: { action?: ToastAction, type?: ToastType }) => (t.action || t.type === 'loading' ? Infinity : 5000)
type Message<T> = string | ((value: T) => string)

/** A queue of toasts: the default one (toast(), the module's functions) or a named one, createToaster(name). */
export function createToaster(name?: string) {
  const store = name ? ((g.__clToasters ??= {})[name] ??= make()) : (g.__clToasts ??= make())
  const notify = () => { for (const listener of store.listeners) listener() }
  const toast = (message: string, options: ToastOptions = {}): number => {
    const id = store.next++
    if (options.duration !== undefined) (store.own ??= new Set()).add(id)
    // as Toast: an unset option stays an undefined key, which an app under exactOptionalPropertyTypes checks here too (#2244)
    store.items = [...store.items, { id, message, action: options.action, type: options.type, icon: options.icon, duration: options.duration ?? lasts(options) } as Toast]
    notify()
    return id
  }
  /** Changes a toast in place (#1257): its message, type, action; its timer starts again. A duration it was given is
   * kept (#2046); the default one follows the update (loading, then success: 5 s). */
  const updateToast = (id: number, patch: Partial<Omit<Toast, 'id'>>) => {
    const own = (store.own ??= new Set())
    if (patch.duration !== undefined) own.add(id)
    store.items = store.items.map((t) => (t.id === id ? { ...t, ...patch, duration: own.has(id) ? patch.duration ?? t.duration : lasts({ ...t, ...patch }) } : t))
    notify()
  }
  /** A loading toast for `promise`, then its success or its error (the promise is returned as it is). */
  const promise = <T>(p: Promise<T>, messages: { loading: string, success: Message<T>, error: Message<unknown> }): Promise<T> => {
    const id = toast(messages.loading, { type: 'loading' })
    const say = <V>(m: Message<V>, v: V) => (typeof m === 'string' ? m : m(v))
    p.then((v) => updateToast(id, { message: say(messages.success, v), type: 'success' }), (e) => updateToast(id, { message: say(messages.error, e), type: 'error' }))
    return p
  }
  return {
    toast: Object.assign(toast, { promise }),
    updateToast,
    dismissToast: (id: number) => { store.items = store.items.filter((t) => t.id !== id); store.own?.delete(id); notify() },
    toasts: (): Toast[] => store.items,
    subscribe: (listener: () => void) => { store.listeners.add(listener); listener(); return () => { store.listeners.delete(listener) } },
    clear: () => { store.items = []; store.own?.clear(); notify() },
  }
}
const main = createToaster()

/**
 * Show a message for `duration` ms (5000 by default; a toast with an action stays until dismissed, so there's time
 * to reach it, and a loading one until it's updated), with at most one action. Polite: it never takes focus.
 * `toast.promise(p, { loading, success, error })` shows a loading toast that becomes p's success or error.
 * @returns its id, for dismissToast() and updateToast()
 */
export const toast = main.toast
/** Changes a toast in place (its message, type, action), keeping its element and focus; its timer starts again. */
export const updateToast = main.updateToast
/** Removes a toast now (its action ran, or it was closed). */
export const dismissToast = main.dismissToast
/** Every toast, oldest first. */
export const toasts = main.toasts
/** Calls `listener` now and on every change; returns how to stop. */
export const subscribeToasts = main.subscribe
/** Removes every toast (tests, or a page that resets). */
export const clearToasts = main.clear

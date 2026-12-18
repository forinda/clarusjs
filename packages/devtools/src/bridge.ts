// What the page gives the panel (#1653): the panel is a same-origin iframe, so it reaches the page's window directly.
// The page side is ui.ts; the panel side is panel/src/components.

/** `window.__clarusjsDevtools` in the page. */
export type Bridge = {
  /** A request to the dev server (rpc.ts). */
  call<T = unknown>(method: string, ...args: unknown[]): Promise<T>
  /** Outlines these elements on the page, with a label; null clears it. */
  highlight(elements: Element[] | null, label?: string): void
  /** Turns the element picker on or off. */
  pick(on: boolean): void
  /** The element picked last, if any: a pick from the hub's dock can come before the panel has loaded. */
  picked: Element | null
  /** Opens a file (path[:line:col], from the root) in the editor, through Vite. */
  openInEditor(file: string): void
  /** The devtools' own element in the page, left out of the tree. */
  host: Element
  /** The app's base (Vite's `base`, ending in /): the panel's paths are base-free. */
  base: string
}

/** Events the page sends on its window. */
export const EVENTS = {
  /** The picker picked an element (detail: { element }). */
  picked: 'clarusjs-devtools:picked',
  /** The picker turned on or off (detail: { on }). */
  pick: 'clarusjs-devtools:pick',
  /** The page's DOM changed: a navigation, a swap, HMR, an island attaching. */
  changed: 'clarusjs-devtools:changed',
  /** The route list changed (clarusjs:routes). */
  routes: 'clarusjs-devtools:routes',
  /** Vite applied an update (a file was saved). */
  updated: 'clarusjs-devtools:updated',
  /** A request's dev trace (#1655; detail: the TraceRecord). */
  trace: 'clarusjs-devtools:trace',
  /** In the panel's own window: the last check's error count (detail: a number), for the rail's badge. */
  errors: 'clarusjs-devtools:errors',
} as const

/** The page's bridge, from inside the panel; none when the panel is opened on its own. */
export const bridge = (): Bridge | undefined => {
  try { return (parent as unknown as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools } catch { return undefined }
}

// What the page gives the panel (#1653): today the panel is a same-origin iframe and finds the bridge on `parent`; the
// bridge itself is plain data and promises, so the same panel can run elsewhere. The page side is ui.ts; the panel side
// is panel/src/components.
import type { HeadReport } from './head-report.ts'
import type { IslandInfo, TreeNode } from './tree.ts'

/**
 * One component or island of the page, as the panel sees it: plain data, no elements, so the panel can sit in another
 * window (a browser extension's) and get it through messages.
 */
export type PageNode = Pick<TreeNode, 'kind' | 'name' | 'file'> & {
  id: number
  depth: number
  /** Its props, server state and live state as text (inspect.ts's show()), read in the page's own window: a function in
   * live state, or a Map, crosses as text (#1857 review). */
  island?: Omit<IslandInfo, 'props' | 'state' | 'live'> & { props: string; state: string; live: string }
}

/**
 * `window.__clarusjsDevtools` in the page: everything the panel asks of it. Plain data in and out, and the page's
 * answers are promises, so a panel in another window (#1650's extension) can reach it through messages instead of
 * `parent`. The page side is ui.ts.
 */
export type Bridge = {
  /** A request to the dev server (rpc.ts). */
  call<T = unknown>(method: string, ...args: unknown[]): Promise<T>
  /** The page's components and islands in page order, the selected one's id (-1: none), and the page's path. */
  page(): Promise<{ nodes: PageNode[]; chosen: number; path: string }>
  /** Selects a node of the last page() and outlines it on the page; -1 clears the selection. */
  choose(id: number): void
  /** Outlines a node of the last page() while hovered; -1 goes back to the selected one's outline. */
  highlight(id: number): void
  /** Turns the element picker on or off. */
  pick(on: boolean): void
  /** Opens a file (path[:line:col], from the root) in the editor, through Vite. */
  openInEditor(file: string): void
  /** The page's head, read as search engines and social sites read it. */
  head(): Promise<HeadReport | null>
  /** Opens a path of this site in the page (one that starts with a single /; anything else is ignored). */
  navigate(path: string): void
  /** Listens for one of EVENTS from the page; returns a function that stops listening. */
  on(event: string, listener: (detail: unknown) => void): () => void
  /** The app's base (Vite's `base`, ending in /): the panel's paths are base-free. */
  base: string
}

/** Events the page sends on its window. */
export const EVENTS = {
  /** The picker picked an element: it is the selected node now (page() says which). */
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

// The listeners the panel added on the page's window, removed when the panel goes (its dock entry closed or reopened):
// else each panel's stay, and keep its document alive (#2060)
const added: (() => void)[] = []
let wrapped: { page: Bridge; panel: Bridge } | undefined
globalThis.addEventListener?.('pagehide', () => { for (const off of added.splice(0)) off() })

/** The page's bridge, from inside the panel; none when the panel is opened on its own. */
export const bridge = (): Bridge | undefined => {
  let page: Bridge | undefined
  try { page = (parent as unknown as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools } catch { return undefined }
  if (!page) return undefined
  // The page's bridge read through (a method it replaces later is the one called), with on() counted
  if (wrapped?.page !== page) wrapped = { page, panel: Object.assign(Object.create(page) as Bridge, { on: (event: string, listener: (detail: unknown) => void) => { const off = page.on(event, listener); added.push(off); return off } }) }
  return wrapped.panel
}

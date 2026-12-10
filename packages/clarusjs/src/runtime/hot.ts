// Island HMR (#53), dev only: a compiled island module that changed calls swap() with its new URL. The page is
// rendered again by the dev server, each of that component's islands gets its new HTML and the new module, and its
// state (and that of islands nested in it) carries over by name. Anything that doesn't line up is a full reload.
// Never part of a build: only dev client modules and the dev script (dev.ts) import it.

import { parse, stringify } from './serialize.ts'

type Hot = Element & { __cl_hot?: () => Record<string, unknown> }
type Page = { status: number; redirected: boolean; type: string; html: string }

// A copy still leaving (@transition, marked by motion.ts) isn't the page's. Not [inert]: an app sets it too (#1224).
const leaving = (el: Element) => {
  for (let n: Node | null = el; n; n = n.parentNode) if ((n as { __cl_gone?: 1 }).__cl_gone) return true
  return false
}

// What the server sent, by node: element attributes, text, an island's outerHTML (dev.ts's morph reads it). And the
// newest module URL (with its `t=`) of each island component swapped, by path: the plain URL is the old module.
export const served = new WeakMap<Node, Map<string, string> | string>()
export const latest = new Map<string, string>()

// Swaps and soft reloads, one at a time: each reads the page the one before left.
let chain: Promise<unknown> = Promise.resolve()
export const queue = (task: () => Promise<unknown> | void): Promise<unknown> => (chain = chain.then(task).catch(() => {}))

// The page as the dev server renders it now, shared by everything one edit sets off (the soft reload, the swaps of the
// islands a .ts imports), so the page is rendered once (#889). One edit's modules carry its time (`t=`); another edit,
// or another page (the URL changed meanwhile), fetches again.
let rendering: { key: string; page: Promise<Page> } | undefined
export const render = (t: unknown, href = location.href): Promise<Page> => {
  const key = `${t} ${href}`
  if (rendering?.key !== key) {
    rendering = { key, page: fetch(href, { headers: { accept: 'text/html' } }).then(async (r) => ({ status: r.status, redirected: r.redirected, type: r.headers.get('content-type') ?? '', html: await r.text() })) }
  }
  return rendering.page
}

export const pathOf = (el: Element): string => new URL(el.getAttribute('src') ?? '', location.href).pathname

// Put `fresh` (the new render's island) in place of `el` with the module at `src`, its state (and that of the islands
// nested in it, in order) carried by name. Its attributes are `el`'s with `own` (props a parent island may have
// changed), else `fresh`'s. The loader attaches it on the next __clAttach.
export function replaceIsland(el: Element, fresh: Element, src: string, own?: boolean): Element {
  const swapped = document.importNode(own ? el : fresh, false)
  swapped.removeAttribute('data-cl-ready')
  swapped.removeAttribute('data-cl-error')
  swapped.setAttribute('src', src)
  swapped.replaceChildren(...[...fresh.childNodes].map((n) => document.importNode(n, true)))
  swapped.setAttribute('s', fresh.getAttribute('s') ?? '{}')
  // State: what the server rendered with, then what the running version had, island by island in page order.
  const before = [el, ...[...el.querySelectorAll('cl-island')].filter((x) => !leaving(x))] as Hot[]
  const after = [swapped, ...swapped.querySelectorAll('cl-island')]
  if (before.length === after.length) {
    before.forEach((b, j) => {
      const state = pathOf(b) === pathOf(after[j]!) ? b.__cl_hot?.() : undefined
      if (state) after[j]!.setAttribute('s', stringify({ ...(parse(after[j]!.getAttribute('s') ?? '{}') as object), ...state }))
    })
  }
  el.replaceWith(swapped)
  served.set(swapped, fresh.outerHTML)
  return swapped
}

/** Swap the islands of the component at `url` (the new module's URL, `…?import&t=…`) in place. */
export async function swap(url: string): Promise<void> {
  const href = location.href
  await queue(async () => {
    const next = new URL(url, href)
    latest.set(next.pathname, next.pathname + next.search)
    // The outermost islands of this component: one nested in another is swapped with it.
    // A copy still leaving isn't counted.
    const mine = (root: ParentNode) => [...root.querySelectorAll('cl-island')].filter((el) => pathOf(el) === next.pathname && !leaving(el) && !el.parentElement?.closest(`cl-island[src="${CSS.escape(el.getAttribute('src')!)}"]`))
    const old = mine(document)
    if (!old.length) return
    try {
      const page = await render(next.searchParams.get('t'), href)
      if (page.status < 200 || page.status > 299) throw new Error(`${page.status}`)
      const fresh = mine(new DOMParser().parseFromString(page.html, 'text/html'))
      if (fresh.length !== old.length) throw new Error('the islands moved')
      old.forEach((el, i) => replaceIsland(el, fresh[i]!, next.pathname + next.search, true))
      // The loader disposes the replaced islands (no longer in the page) and attaches the new ones.
      await (globalThis as { __clAttach?: (root: ParentNode) => Promise<void> }).__clAttach?.(document)
      if (document.querySelector('cl-island[data-cl-error]')) throw new Error('the new version failed to attach')
    } catch (err) {
      console.warn('[clarusjs] reloading: the changed island could not be swapped in place', err)
      location.reload()
    }
  })
}

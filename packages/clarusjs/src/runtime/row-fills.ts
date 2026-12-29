// #1263: an island's row templates. The fills of its <slot>s in a @for are modules of their author (named in the
// island's `f` attribute), loaded with the island, before attach; the rows the browser adds render through them.
// Only islands with a row template import this.
import { parse } from './serialize.ts'
import { effect } from './signals.ts'

type Fill = (data: object) => string
const loaded = new WeakMap<Element, Record<string, Fill>>()
const taken = new WeakMap<Element, Record<string, Fill>>() // held fills an island took, by name

/** Load the island's fills: the loader waits for it before attach. @internal */
export async function loadFills(el: Element, load: (src: string) => Promise<unknown> = (src) => import(/* @vite-ignore */ new URL(src, location.href).href)): Promise<void> {
  const f = el.getAttribute('f')
  if (!f) return
  // As the loader's island modules: from this page's origin or the loader's own, never another site's or a data: URL
  const origin = (url: string) => new URL(url, location.href).origin
  // A fill this page rendered in the browser (a client route) is held, not a module: taken once, by this island, which
  // keeps it for a retried load (#1875 review). A cl-fill: name the page doesn't hold, or another island took, falls to
  // the origin check below and fails it (its origin is "null").
  const held = (globalThis as { __clFills?: Map<string, Fill> }).__clFills
  const mine = taken.get(el) ?? {}
  taken.set(el, mine)
  const entries = await Promise.all(Object.entries(parse(f) as Record<string, string>).map(async ([name, src]) => {
    const fill = mine[src] ?? held?.get(src)
    if (fill) return held?.delete(src), (mine[src] = fill), [name, fill] as const
    const o = origin(src)
    if (o == 'null' || (o != location.origin && o != origin(import.meta.url))) throw src
    return [name, ((await load(src)) as { render: Fill }).render] as const
  }))
  loaded.set(el, Object.fromEntries(entries))
}

/** A row's slot range: the fill's HTML for the row's data, else the slot's fallback. @internal */
export function rowSlot(root: Element, name: string, data: object, fallback: () => string): string {
  const fill = loaded.get(root)?.[name]
  return `<!--[s-->${fill ? fill(data) : fallback()}<!--]s-->`
}

/**
 * #1961: a row template's hole, rendered again as `html()` (the hole's markers and the slot range) when the data it
 * passes changes; not on attach, where the server's (or the new row's) HTML is already it. @internal
 */
export function rowSlotIn(hole: { start: Comment; end: Comment }, html: () => string): void {
  let first = true
  effect(() => {
    const t = document.createElement('template')
    t.innerHTML = html()
    if (first) return void (first = false)
    while (hole.start.nextSibling && hole.start.nextSibling !== hole.end) hole.start.nextSibling.remove()
    // its own markers dropped: the hole's stay
    hole.end.before(...[...t.content.childNodes].slice(1, -1))
  })
}

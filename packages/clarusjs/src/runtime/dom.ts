// Attach helpers: find markers in server HTML and keep them updated. Browser only. Never re-renders existing HTML;
// only @if branches and @for rows that did not exist on the server are rendered here.
import { attrValue, spreadAttrs } from './attrs.ts'
import { display, rowKey } from './display.ts'
import { afterWiring, batch, currentOwner, effect, onDispose, scope, state, untrack, within, type ReadSignal, type Signal } from './signals.ts'

// A branch's, row's or region's scope (#1299): its block disposes it, not the run of the block's effect that made it
// (an @if re-run that keeps its branch keeps its wiring). Its markers and marked elements are found in one walk, kept
// while it wires (#1301 P5). @internal
export const detached = (fn: () => void): (() => void) => within(null, () => scope(() => keepSlots(fn)))

/** @internal Compiled components call this; apps don't. A hole's markers; `more`: its other copies (#1962: content a component places at two <slot>s). */
export type Hole = { start: Comment; end: Comment; more?: Hole[] }
/** @internal Compiled components call this; apps don't. */
export type Block = { start: Comment; end: Comment; k: number }
type Range = { start: Comment; end: Comment }
export type For = Range & { rows: Range[]; empty: Range | null }

/**
 * Where wiring looks for its markers: a whole island, or one @for row inside it. A row template repeats its marker
 * numbers once per row, so code wiring a row only looks between that row's markers.
 * @internal Compiled components call this; apps don't.
 */
export type Ctx = Element | { root: Element; start: Comment; end: Comment }

const rootOf = (ctx: Ctx): Element => ('root' in ctx ? ctx.root : ctx)

/** Is `node` inside `ctx` (always true for a whole island)? */
function inside(ctx: Ctx, node: Node): boolean {
  if (!('root' in ctx)) return true
  return !!(ctx.start.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) &&
    !!(ctx.end.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING)
}

/**
 * The island that owns `node` (#465): its nearest <cl-island>, except that each slot range (`<!--[s-->…<!--]s-->`) it
 * sits inside moves ownership one island outward, so content an island passes to another stays its own. Null when
 * no island owns it. An [s the parser left without its ]s runs to the end of its parent.
 * @internal
 */
export function owner(node: Node): Element | null {
  let out = 0
  for (let n: Node | null = node; n; n = n.parentNode) {
    if (n !== node && (n as Element).localName === 'cl-island') {
      if (!out) return n as Element
      out--
    }
    out += openSlots(n)
  }
  return null
}

// What each island provides (#465), for the components it holds that another island re-renders.
const provided = new WeakMap<Element, object>()
/** @internal An island's provide()s, for content another island re-renders inside it. */
export function provideOn(root: Element, cx: object): void { provided.set(root, cx) }
/**
 * The context a region renders with: its island's own, plus what each island holding the region (it sits in their
 * slot ranges, between them and `root`) provides, inner ones first. Spreading (Object.assign drops a __proto__ key)
 * reads the getters now, so the region follows the values it read. Rows and branches that render components call it
 * from their own HTML (#864), so a site without them doesn't ship it.
 * @internal
 */
export function contextAt(node: Node, root: Element, own?: object): object | undefined {
  let cx: object | undefined
  for (let n = node.parentNode; n && n !== root; n = n.parentNode) if ((n as Element).localName === 'cl-island') cx = { ...provided.get(n as Element), ...cx }
  return cx ? { ...own, ...cx } : own
}

/** Slot ranges still open at `n`, among the siblings before it (#465). @internal */
export function openSlots(n: Node): number {
  if (slots) {
    // While keepSlots() runs: from the nearest sibling on the left already counted, then rightwards, keeping each count. A list's
    // rows then cost one pass, not one walk back per row. Left to right it's a depth: [s opens, ]s closes an open one.
    const todo: Node[] = []
    let s = n.previousSibling
    while (s && !slots.has(s)) { todo.push(s); s = s.previousSibling }
    let depth = s ? step(slots.get(s)!, s) : 0
    for (let i = todo.length - 1; i >= 0; i--) { slots.set(todo[i]!, depth); depth = step(depth, todo[i]!) }
    slots.set(n, depth)
    return depth
  }
  let open = 0
  let closed = 0
  for (let s = n.previousSibling; s; s = s.previousSibling) {
    if (s.nodeType !== 8) continue
    const d = (s as Comment).data
    if (d === ']s') closed++
    else if (d === '[s') closed ? closed-- : open++
  }
  return open
}

// The slot ranges open before each node (#589 review), kept while keepSlots() runs: an island’s attach, a forms refresh.
let slots: WeakMap<Node, number> | null = null
const step = (depth: number, n: Node) => (n.nodeType !== 8 ? depth : (n as Comment).data === '[s' ? depth + 1 : (n as Comment).data === ']s' && depth ? depth - 1 : depth)
/** The DOM's shape changed: counts kept so far may be wrong. */
/** @internal Nodes were added or removed: cached slot ranges are stale. */
export const reshaped = () => { if (slots) slots = new WeakMap(), scans = new WeakMap() }
// Each context's markers, kept while keepSlots() runs like the slot counts (#1301 P5): an island's holes, blocks, lists
// and regions are found in one walk, not one per call.
let scans: WeakMap<Ctx, Scan> | null = null
/**
 * Run `fn` with openSlots() counts kept between calls; nothing outside this file may add or remove nodes meanwhile.
 * @internal The loader (attach) and the forms engine (refresh) call this.
 */
export function keepSlots<T>(fn: () => T): T {
  if (slots) return fn()
  slots = new WeakMap()
  scans = new WeakMap()
  try { return fn() } finally { slots = scans = null }
}

/**
 * Find every marker in `ctx`, skipping nested islands:
 * holes `<!--[N-->`, @if blocks `<!--[bN:K-->`, @for lists `<!--[fN-->` with rows `<!--[r-->` and `<!--[e-->`,
 * all closed by `<!--]-->`.
 */
type Scan = { holes: Hole[]; blocks: Block[]; fors: For[]; regions: Range[]; marks: Record<string, Element[]> }
function scan(ctx: Ctx): Scan {
  const kept = scans?.get(ctx)
  if (kept) return kept
  const root = rootOf(ctx)
  const holes: Hole[] = []
  const blocks: Block[] = []
  const fors: For[] = []
  const regions: Range[] = []
  const marks: Record<string, Element[]> = {}
  // Element.prototype's: a form's field named getAttribute would shadow it (#1512)
  const get = Element.prototype.getAttribute
  // kind: '' a hole, else the marker's letter
  type Open = { kind: string; index: number; k: number; start: Comment; rows: Range[]; empty: Range | null }
  const open: Open[] = []
  const take = (c: Comment) => {
    const data = c.data
    const push = (kind: string, index = 0, k = 0) => open.push({ kind, index, k, start: c, rows: [], empty: null })
    const m = /^\[(?:b(\d+):(-?\d+)|([fc]?)(\d+))$/.exec(data)
    if (m) push(m[1] ? 'b' : m[3]!, +(m[1] ?? m[4]!), +m[2]!)
    else if (/^\[(r(:|$)|e$)/.test(data)) push(data[1]!) // a row (<!--[r--> or, keyed, <!--[r:KEY-->) or @empty, not an author's <!--[x]-->
    else if (data === ']' && open.length) {
      const o = open.pop()!
      const parent = open[open.length - 1]
      // A hole twice (#1962: slot content placed twice): its copies go with the first, so text() updates each.
      // ponytail: blocks and lists placed twice still wire their last copy only (the copies would each need a scope)
      if (o.kind === '') { const h = { start: o.start, end: c }; holes[o.index] ? (holes[o.index]!.more ||= []).push(h) : (holes[o.index] = h) }
      else if (o.kind === 'b') blocks[o.index] = { start: o.start, end: c, k: o.k }
      else if (o.kind === 'f') fors[o.index] = { start: o.start, end: c, rows: o.rows, empty: o.empty }
      else if (o.kind === 'c') regions[o.index] = { start: o.start, end: c }
      else if (parent?.kind === 'f') {
        if (o.kind === 'r') parent.rows.push({ start: o.start, end: c })
        else parent.empty = { start: o.start, end: c }
      }
    }
  }
  // One pass (#465): `level` counts the islands entered below this one, minus the slot ranges entered (each moves its
  // content one island out), so the island's own comments are at 0 and nothing below 0 is (as owner() says, linearly).
  // The siblings from `first` up to `stop` (not included), and what they hold.
  const visit = (first: Node | null, stop: Node | null, level: number) => {
    let ranges = 0
    for (let n = first; n && n !== stop; n = n.nextSibling) {
      if (n.nodeType === 1) {
        if (!level && (near || inside(ctx, n))) for (const k of ['e', 'a', 'u', 'form']) { const v = get.call(n, 'data-cl-' + k); if (v) (marks[k + v] ||= []).push(n as Element) }
        level < 0 || visit(n.firstChild, null, level + ((n as Element).localName === 'cl-island' ? 1 : 0))
      }
      else if (n.nodeType !== 8) continue
      else if ((n as Comment).data === '[s') { ranges++; level-- }
      else if ((n as Comment).data === ']s') { if (ranges) { ranges--; level++ } }
      else if (!level && (near || inside(ctx, n))) take(n as Comment)
    }
  }
  // A row whose markers are siblings: only between them, not the whole island once per row. Otherwise (a <tr> row
  // straight in a <table>: the parser puts a <tbody> between them) the whole island, kept to the row's range.
  const near = 'root' in ctx && ctx.start.parentNode === ctx.end.parentNode
  if (near) visit(ctx.start.nextSibling, ctx.end, 0)
  else visit(root.firstChild, null, 0)
  const out = { holes, blocks, fors, regions, marks }
  scans?.set(ctx, out)
  return out
}

/** Hole markers in `ctx`, by index. @internal */
export function holes(ctx: Ctx): Hole[] {
  return scan(ctx).holes
}

/** @if block markers in `ctx`, by index. @internal */
export function blocks(ctx: Ctx): Block[] {
  return scan(ctx).blocks
}

// #1897: while the browser renders the HTML of a branch, a row or a child, a child component's from() doesn't subscribe:
// the island it is, once attached, does (a ?render module's own effect() and browser are the build's, vite/plugin.ts)
function rendering<T>(fn: () => T): T {
  const g = globalThis as { __clRender?: number }
  g.__clRender = (g.__clRender ?? 0) + 1
  try { return fn() } finally { g.__clRender!-- }
}

/** `html` parsed as content of `p`: inside <svg>, it only parses as SVG within an <svg> of its own (#831); not in the
 * HTML integration points (<foreignObject>, <desc>, <title>), whose content is HTML. Inside <math>, as MathML within a
 * <math> of its own (#1911); not in its text points (<mi>, <mo>, <mn>, <ms>, <mtext>) or <annotation-xml>. */
function parse(html: string, p: Node): Node {
  const t = document.createElement('template')
  const tag = p instanceof SVGElement ? !/^(foreignObject|desc|title)$/.test(p.localName) && 'svg'
    : (p as Element).namespaceURI == 'http://www.w3.org/1998/Math/MathML' && !/^(m[ions]|mtext|annotation-xml)$/.test((p as Element).localName) && 'math'
  t.innerHTML = tag ? `<${tag}>` + html : html
  return tag ? t.content.firstChild! : t.content
}

/** Turn HTML into nodes and put them before `end`; returns the first and last inserted node. @internal */
export function insertHtml(html: string, end: Node, gone?: unknown): { first: Node | null; last: Node | null } {
  const p = end.parentNode!
  const c = parse(html, p)
  const first = c.firstChild
  const last = c.lastChild
  ;(end as ChildNode).before(...c.childNodes)
  reshaped()
  // Child islands in the new HTML attach like the ones on the page (the loader registers this hook), and ones `gone`
  // from the page are released. Only then: the scan covers the whole parent, so an @if per row (a filter) was a scan
  // of every row per row (#843).
  if (gone || html.includes('<cl-i')) (globalThis as { __clAttach?: (root: ParentNode) => void }).__clAttach?.(p)
  return { first, last }
}

/**
 * Whether `n` is or holds a <cl-island>: one leaving the page has the loader's hook called, which releases it. Through
 * Element.prototype: a form's control named querySelector would shadow the method (#1346 review).
 */
export const hasIsland = (n: Node): boolean => n instanceof Element && (n.localName == 'cl-island' || !!Element.prototype.querySelector.call(n, 'cl-island'))

/** The nodes from `start` to `end`, both included. */
function rangeNodes(start: Node, end: Node): Node[] {
  const nodes: Node[] = []
  for (let n: Node | null = start; n; n = n.nextSibling) {
    nodes.push(n)
    if (n === end) break
  }
  return nodes
}

/**
 * #909: the branch holding focus went. Once the event that removed it is handled, focus moves to the first focusable element after the block's start (the new
 * branch's first, else what follows it), so it neither drops to <body> nor stays on a node that's leaving (inert).
 * @internal
 */
export function refocus(start: Node, held: unknown): void {
  // Every element after it whose tabIndex says the keyboard reaches it; ponytail: a hidden one (display: none) isn't skipped
  // and takes no focus, leaving it on <body> as before.
  // In a task of its own: moved during a keydown, focus would take the key's click (Enter in a field pressing the button
  // that replaced it). Only if nothing took focus meanwhile (the app's own focus() after tick() wins).
  const off = ':disabled,[inert],[inert] *'
  if (held) setTimeout(() => {
    if ((document.activeElement ?? document.body).matches('body,' + off)) for (const el of (start.getRootNode() as ParentNode).querySelectorAll<HTMLElement>('*')) {
      if (start.compareDocumentPosition(el) & 4 && el.tabIndex >= 0 && !el.matches(off)) return el.focus()
    }
  })
}

/**
 * An @if block. `which()` picks the branch (-1 for none). The server-rendered branch is wired in place; a change
 * removes the old branch (disposing its effects and handlers), inserts the new branch's HTML and wires it.
 * @internal Compiled components call this; apps don't.
 */
export function block(ctx: Ctx, index: number, which: () => number, branches: { html: (at: Node) => string; wire: () => void }[]): void {
  const b = blocks(ctx)[index]
  if (!b) return
  let current = b.k
  let dispose: (() => void) | null = null
  let first = true
  onDispose(() => dispose?.()) // removing the enclosing branch or row removes this one's too
  effect(() => {
    const k = which()
    untrack(() => {
      if (!first && k === current) return
      if (k !== current) {
        dispose?.()
        // dev only: attach replacing the server's branch loses a field typed in or focused (#1114)
        if (first && (import.meta as { env?: { DEV?: boolean } }).env?.DEV) for (let n = b.start.nextSibling; n && n !== b.end; n = n.nextSibling) {
          // Element.prototype's: a form's control named querySelectorAll would shadow the method (#1331 review)
          for (const f of n instanceof Element ? [n, ...Element.prototype.querySelectorAll.call(n, 'input,textarea,select')] : []) {
            // Untouched: its default as written, or as the browser fills it in (a range's middle, a color's black; a
            // select's last [selected] option, else as below)
            let changed = false
            // a file input takes no value but '' (its value attribute would throw): changed once it has files
            if (f instanceof HTMLInputElement && f.type == 'file') changed = !!f.files?.length
            else if (f instanceof HTMLInputElement) {
              const d = f.cloneNode() as HTMLInputElement
              d.value = f.defaultValue
              changed = (f.value !== f.defaultValue && f.value !== d.value) || f.checked !== f.defaultChecked
            } else if (f instanceof HTMLTextAreaElement) changed = f.value !== f.defaultValue
            else if (f instanceof HTMLSelectElement) {
              const o = [...f.options], marked = o.filter((x) => x.hasAttribute('selected'))
              // a list box (size > 1) starts with none selected; a drop-down with its first enabled option
              changed = f.multiple ? o.some((x) => x.selected !== x.hasAttribute('selected'))
                : f.selectedIndex !== (marked.length ? o.indexOf(marked.at(-1)!) : Number(f.getAttribute('size')) > 1 ? -1 : o.findIndex((x) => !x.disabled))
            }
            if (changed || f === document.activeElement) console.warn(`[clarusjs] @if: attach replaced the server's branch, losing ${f.outerHTML.slice(0, 60)}: the browser picked another branch`)
          }
        }
        // An island leaving still calls the loader's hook, which releases islands no longer on the page (#1346 review)
        let gone: unknown, held: unknown
        for (let n; (n = b.start.nextSibling!) != b.end; n.remove()) gone ||= hasIsland(n), held ||= n.contains(document.activeElement)
        insertHtml(k >= 0 ? rendering(() => branches[k]!.html(b.end)) : '', b.end, gone)
        refocus(b.start, held)
        current = k
      }
      first = false
      dispose = k >= 0 ? detached(() => branches[k]!.wire()) : null
    })
  })
}

/**
 * A child component inside an island whose props or content read state. `html()` renders it with the current
 * values; when anything it read changes, the old HTML is disposed and replaced, and `wire()` wires the island's own
 * holes and events in the child's slot content again. A stateful child is remounted with its new props.
 */
/**
 * At attach (#1079): the nodes from `o` to `end` in `p` made to match the browser's render `fresh`, in place, by position.
 * Text and markers are set; an element of the same tag is kept and matched inside (a nested island of the same
 * component is kept whole: its DOM is its own; another component's replaces it, #1455); a text node or marker the render doesn't have is removed, one it has is inserted, and an element of
 * another tag is replaced. So a field typed into before attach, the element the loader replays a click on, and nested
 * islands stay. True if it put an element in (its islands need attaching) or took an island out (it needs releasing).
 * An attribute the render sets differently is set (#1229: a tab selected from location.hash); none is removed, and
 * tabindex and open stay, as behaviours ([use]: roving tabindex) may have set them already.
 * Later, when the island updates a child (#844), `u` is given: attributes are made the render's too (but `open`, which
 * the user toggles, is only added: comparing with the last render would keep a closed one closed), and a nested island
 * takes its new props through `u`, or is replaced when it can't.
 */
const morph = (p: Node, o: Node | null, end: Node | null, fresh: Node[], u?: false | ((el: Element, next: Element) => boolean)): boolean => {
  let added = false
  const drop = () => { const n = o!.nextSibling; added ||= hasIsland(o!); (o as ChildNode).remove(); o = n }
  for (const f of fresh) {
    while (o != end && o!.nodeType != 1 && o!.nodeName != f.nodeName) drop()
    const e = o as Element
    const g = f as Element
    const island = e?.localName == 'cl-island'
    // A nested island is kept only as the same component, by name and source (#1455: a row's @if picked another one)
    if (o != end && o!.nodeName == f.nodeName && !(island && (u ? !u(e, g) : ['c', 'src'].some((a) => e.getAttribute(a) != g.getAttribute(a))))) {
      if (o!.nodeType != 1) o!.nodeValue != f.nodeValue && (o!.nodeValue = f.nodeValue)
      else if (!island) {
        // Through Element.prototype: a form's control named getAttribute (or the rest) shadows the method (#1512 review)
        const A = Element.prototype
        const at = (x: Element, n: string) => A.getAttribute.call(x, n)
        for (const n of A.getAttributeNames.call(g)) at(e, n) != at(g, n) && (u || n != 'tabindex' && n != 'open') && A.setAttribute.call(e, n, at(g, n)!)
        if (u) for (const n of A.getAttributeNames.call(e)) n == 'open' || at(g, n) != null || A.removeAttribute.call(e, n)
        added = morph(o!, o!.firstChild, null, [...f.childNodes], u) || added
      }
      o = o!.nextSibling
    } else {
      if (o != end && o!.nodeType == 1 && f.nodeType == 1) drop()
      p.insertBefore(f, o)
      added ||= f.nodeType == 1
    }
  }
  while (o != end) drop()
  return added
}
/** The one <cl-island> among `nodes` (blank text aside), or null. */
const onlyIsland = (nodes: Node[]): Element | null => {
  const kept = nodes.filter((n) => n.nodeType !== 3 || n.textContent!.trim())
  return kept.length === 1 && (kept[0] as Element).localName === 'cl-island' ? (kept[0] as Element) : null
}

/**
 * An @await's promise in an island (#430): `k()` is 0 while it's pending, 1 once it resolved, 2 once it rejected
 * (tracked, so a block follows it); `v()` is the value or error. When the expression's signals change, a new
 * promise starts (back to pending) and only the newest one's answer counts. Without @catch the compiler passes the
 * island's `ctx`: a rejection is then logged in development, naming the component (#867), and reported in production. @internal
 */
export function awaited(fn: () => unknown, ctx?: Ctx): { k(): number; v(): unknown } {
  const k = state(0)
  let v: unknown
  let run = 0
  onDispose(() => { run++ }) // an answer after the island is gone changes nothing
  effect(() => {
    const p = fn()
    const id = ++run
    untrack(() => k.set(0))
    Promise.resolve(p).then(
      (x) => { if (id === run) { v = x; k.set(1) } },
      (e) => {
        if (id !== run) return // superseded, or the island is gone: nothing shows it, nothing to say
        // No @catch shows it, so say so: in development naming the component (Vite replaces import.meta.env.DEV), in
        // production through reportError (#867·4: the console and window 'error', as an uncaught error would be)
        if (ctx) (import.meta as { env?: { DEV?: boolean } }).env?.DEV ? console.error(`[clarusjs] ${rootOf(ctx).getAttribute('c')}: @await rejected and has no @catch`, e) : reportError(e)
        if (id === run) { v = e; k.set(2) } // a window 'error' listener may have started a newer run meanwhile
      },
    )
  })
  return { k: () => k.get(), v: () => v }
}

// True while an updated region wires its content again: a region made then has no server HTML to keep, so its first
// render is an update (attributes it no longer has go), not an attach (ui-site's access example: View stayed disabled).
let rewiring = false
/** @internal Compiled components call this; apps don't. */
export function region(ctx: Ctx, index: number, html: (cx?: object) => string, wire: () => void, cx?: object): void {
  const r = scan(ctx).regions[index]
  if (!r) return
  let dispose: (() => void) | null = null
  let first = !rewiring
  let last: string
  onDispose(() => dispose?.())
  effect(() => {
    const next = rendering(() => html(contextAt(r.start, rootOf(ctx), cx)))
    untrack(() => {
      if (next == last) return // the same HTML: nothing to do, and its wiring stays (#844)
      last = next
      const p = r.end.parentNode!
      const between: Node[] = []
      for (let n = r.start.nextSibling; n && n !== r.end; n = n.nextSibling) between.push(n)
      const fresh = [...parse(next, p).childNodes] // in <svg>, as SVG
      const old = onlyIsland(between)
      const island = onlyIsland(fresh)
      const update = (globalThis as { __clUpdate?: (el: Element, next: Element) => boolean }).__clUpdate
      // At attach the server's HTML stays, matched in place to what the browser renders (#1079: a store seeded in the
      // browser, which the server couldn't see). A nested island attaches itself, with the browser's props (#1134).
      // Later, the child is patched in place (#844): focus, typed text and an open <details> in it stay, and a nested
      // island with new props is updated in place (DOM and state kept), not replaced.
      if (!first) dispose?.()
      if (!first || !old) {
        // islands put in attach, ones dropped are released
        const changed = morph(p, r.start.nextSibling, r.end, fresh, !first && update)
        reshaped()
        if (changed) (globalThis as { __clAttach?: (root: ParentNode) => void }).__clAttach?.(p as ParentNode)
      } else if (island && old.getAttribute('p') != island.getAttribute('p')) update?.(old, island)
      const was = rewiring
      rewiring = !first
      first = false
      try { dispose = detached(wire) } finally { rewiring = was }
    })
  })
}

const selectors = new WeakMap<ReadSignal<unknown>, Map<unknown, Signal<boolean>>>()
/**
 * #1301 P6: `key === s.get()`, read so that a change of `s` re-runs only the readers of the old and the new key (the
 * compiler writes it for a @for row's `row.KEY === S`). One map per signal, from key to a boolean, and one effect
 * outside any row that flips the two.
 * ponytail: a key stays in the map after its rows go (bounded by the keys ever compared); count readers if a list
 * churns through many keys.
 * @internal
 */
export function is(s: ReadSignal<unknown>, key: unknown): boolean {
  let m = selectors.get(s)
  if (!m) {
    const keys = m = new Map()
    selectors.set(s, m)
    let was: unknown
    within(null, () => effect(() => { const v = s.get(); untrack(() => { keys.get(was)?.set(false); keys.get(v)?.set(true) }); was = v }))
  }
  let b = m.get(key)
  if (!b) m.set(key, b = state(untrack(() => s.get()) === key))
  return b.get()
}

type Row = Range & { key: unknown; item: Signal<unknown>; index: Signal<number>; dispose: () => void }

/**
 * @transition around a @for (clarusjs/motion): `in` gets each new row's nodes (`initial` for the server's rows on
 * attach), `out` a removed row's (instead of removing them), both with the row's key, and the update runs inside
 * `frame` so moves can be measured before and after.
 * @internal
 */
export type ForTransition = { in(nodes: Node[], initial?: boolean, key?: unknown): void; out(nodes: Node[], key: unknown): void; frame(start: Node, end: Node, run: () => void): void }

/**
 * A @for list. Rows the server rendered are adopted in place. When the list changes, rows are matched by key:
 * kept rows keep their DOM nodes (moved only when out of order) and get the new item and index through their
 * signals; new rows are rendered and wired; removed rows are disposed and removed. `@empty` content is shown while
 * the list is empty.
 * @internal Compiled components call this; apps don't.
 */
export function forBlock(
  ctx: Ctx,
  index: number,
  list: () => unknown,
  keyOf: (item: any, i: number) => unknown,
  row: { html: (item: any, i: number, list: unknown[], at: Node) => string; wire: (ctx: Ctx, item: Signal<any>, index: Signal<number>, count: Signal<number>) => void; lazy?: Lazy },
  empty: { html: (at: Node) => string; wire: (ctx: Ctx) => void } | null,
  t?: ForTransition,
): void {
  const f = scan(ctx).fors[index]
  if (!f) return
  const root = rootOf(ctx)
  let rows: Row[] = []
  let emptyRange: (Range & { dispose: () => void }) | null = null
  let first = true
  let recreated = false
  const count = state(0) // the list's length, for rows using $count, $last…

  // #1301 P9: server rows the compiler marks lazy wait here, by their start marker, until something needs them
  const waiting = new Map<Node, Row>()
  const wake = (r?: Row) => r && waiting.delete(r.start) && (r.dispose = detached(() => row.wire({ root, ...r }, r.item, r.index, count)))
  const wakeAll = () => waiting.forEach(wake)
  const wireRow = (range: Range, key: unknown, item: unknown, i: number, later?: unknown): Row => {
    const r = { ...range, key, item: state(item), index: state(i), dispose: () => {} }
    waiting.set(r.start, r)
    if (!later) wake(r)
    return r
  }
  const wireEmpty = (range: Range) => ({ ...range, dispose: empty ? detached(() => empty.wire({ root, ...range })) : () => {} })

  onDispose(() => {
    waiting.clear()
    for (const r of rows) r.dispose()
    emptyRange?.dispose()
  })

  effect(() => {
    const l = (list() ?? []) as Iterable<unknown>
    // read, never changed: an array as it is, unless it has a hole (delete rows[i]), which a copy makes undefined
    const items = Array.isArray(l) && !l.includes(undefined) ? l : [...l]
    untrack(() => batch(() => {
      wakeAll() // a change to the list: every row waiting is wired first, and then updated as any other
      count.set(items.length) // with the rows' new indices below, in one batch: $last doesn't flip on the way
      let keys = items.map((item, i) => keyOf(item, i))
      // The same keys in the same order as the rows (an item changed, as a path write does): unique already, and each
      // row just gets its item; the keyed diff and the reorder below are skipped.
      const same = keys.length == rows.length && rows.every((r, i) => r.key === keys[i])
      // Keys, made unique: a repeated key would make two rows share one identity.
      const seen = new Set<unknown>()
      if (!same) keys = keys.map((key, i) => {
        if (seen.has(key)) {
          // Development only: Vite replaces import.meta.env.DEV, so a production build drops it (no ImportMeta
          // declaration needed: consumers of this source typecheck without one).
          if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
            let s: string | undefined
            try { s = JSON.stringify(key) } catch {} // a cycle or a bigint: String() below
            console.warn(`[clarusjs] @for: duplicate key ${s ?? String(key)}; rows with repeated keys are matched by position`)
          }
          key = `${String(key)}\u0000${i}`
        }
        seen.add(key)
        return key
      })

      // #842 P6, development only: every row recreated as no new item is an old one (a refetch keyed by objects)
      if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV && !same && !recreated && rows.length && keys.length) {
        const had = new Set(rows.map((r) => r.key))
        if (keys.every((k) => Object(k) === k && !had.has(k))) { // object keys, none old
          recreated = true
          console.warn('[clarusjs] @for: every row was recreated, its object keys all new; for the same records fetched again, track by an id (track item.id)')
        }
      }

      if (first) {
        first = false
        // The server's rows are adopted in place: by position when the list is as long, else (the browser's list isn't
        // the one the server rendered: it read something the server couldn't, the URL, storage) those whose track key
        // it still has, wired with its items (#1753); the rest are dropped, and the update below adds, drops and orders
        // rows as for any change. Rows are detached from the island's scope: one that throws undoes those wired before
        // it (#1311 review).
        const all = f.rows.length == items.length
        let at = new Map(all ? [] : keys.map((k, i) => [rowKey(k), i]))
        // Two keys one marker (1 and "1"): which server row is whose isn't known, so none is adopted (#1777 review)
        if (at.size < keys.length) at = new Map()
        try {
          f.rows.forEach((range, i) => {
            const key = range.start.data.slice(3)
            if (!all && (i = at.get(key)!, !at.delete(key))) for (const node of rangeNodes(range.start, range.end)) node.parentNode?.removeChild(node)
            // #1301 P9: a row waits only when it's surely the server's (all there, its track key on its marker)
            else rows.push(wireRow(range, keys[i], items[i], i, row.lazy && all && key && key == rowKey(keys[i])))
          })
        } catch (x) { for (const r of rows) r.dispose(); throw x }
        if (f.empty) emptyRange = wireEmpty(f.empty)
        if (t) for (const r of rows) t.in(rangeNodes(r.start, r.end), true)
        if (all) return
        reshaped()
      }

      // With @transition, the update runs inside t.frame (clarusjs/motion measures rows before and after it).
      // keepSlots: a new row's owner() reuses the counts before it (#908).
      let islands = false
      const update = () => keepSlots(() => {
        if (same) return rows.forEach((r, i) => r.item.set(items[i]))
        const added: Row[] = []
        const old = new Map(rows.map((r) => [r.key, r]))
        let html = ''
        const next = items.map((item, i) => {
          const kept = old.get(keys[i])
          if (kept) {
            old.delete(keys[i])
            kept.item.set(item)
            kept.index.set(i)
            return kept
          }
          html += `<!--[r-->${rendering(() => row.html(item, i, items, f.end))}<!--]-->`
          return i as unknown as Row // a new row: made below
        })
        // The new rows parsed in one go (#1301 P10: 10,000 rows' parsing 106 ms → 62 ms, Chromium), then split back into
        // rows by their markers, which balance: each runs from a [r to the ] that brings the depth back to 0
        if (html) {
          islands ||= html.includes('<cl-island')
          // not insertHtml: a row's [s and ]s balance, and forBlock attaches islands (#908)
          let c = parse(html, f.end.parentNode!), ends: Node[] = []
          // inside <svg>, the rows parsed inside an <svg> of its own: out of it, as one piece (#1788 review)
          if (c.nodeType != 11) { const g = document.createRange(); g.selectNodeContents(c); c = g.extractContents() }
          let d = 0, j = 0
          // only the compiler's markers count (as scan() takes them), not an author's <!--[note--> (#1788 review)
          for (const n of c.childNodes) if (n.nodeType == 8) /^\[(b\d|[fc]?\d|r(:|$)|e$)/.test((n as Comment).data) ? d++ || ends.push(n) : (n as Comment).data == ']' && !--d && ends.push(n)
          // in one piece: spread, a big update would pass the engine's argument limit (#1788 review)
          f.end.parentNode!.insertBefore(c, f.end)
          items.forEach((item, i) => typeof next[i] == 'number' && added.push((next[i] = wireRow({ start: ends[j++] as Comment, end: ends[j++] as Comment }, keys[i], item, i))))
        }
        for (const r of old.values()) {
          islands = true // the loader's pass releases islands that left with it
          r.dispose()
          // With @transition, a removed row leaves first (clarusjs/motion), else it goes now.
          if (t) t.out(rangeNodes(r.start, r.end), r.key)
          else for (const n of rangeNodes(r.start, r.end)) n.parentNode?.removeChild(n)
        }
        reshaped()
        // Put rows in order, moving the fewest (#841 P4): those outside the longest run of kept rows already in order
        // (patience sorting: m[k] is where in next the run k + 1 long with the smallest last place ends, b links back).
        // Placed from the last row back, each just before the one after it (a new row already there stays). A moved row keeps focus (#844): moveBefore
        // moves without blurring where the browser has it; elsewhere focus is put back after (a field's selection with
        // it: focus() restores the one it had).
        const p = f.start.parentNode as Node & { moveBefore?: Node['insertBefore'] }
        const move = p.moveBefore ?? p.insertBefore
        const a = document.activeElement as HTMLElement | null
        const was = new Map(rows.map((r, i) => [r, i]))
        const m: number[] = [], b: number[] = []
        next.forEach((r, i) => {
          const o = was.get(r)
          if (o == null) return
          let lo = 0, hi = m.length
          while (lo < hi) { const h = (lo + hi) >> 1; was.get(next[m[h]!]!)! < o ? (lo = h + 1) : (hi = h) }
          b[i] = m[lo - 1]!
          m[lo] = i
        })
        const stay = new Set<Row>()
        for (let i = m[m.length - 1]; i != null; i = b[i]) stay.add(next[i]!)
        let ref: Node = f.end
        for (let i = next.length; i--; ref = next[i]!.start) if (!stay.has(next[i]!) && next[i]!.end.nextSibling != ref) {
          for (const n of rangeNodes(next[i]!.start, next[i]!.end)) move.call(p, n, ref)
          reshaped()
        }
        if (a != document.activeElement) a?.focus()
        rows = next
        if (t) for (const r of added) t.in(rangeNodes(r.start, r.end), false, r.key)
      })
      if (t) t.frame(f.start, f.end, update)
      else update()
      if (islands) (globalThis as { __clAttach?: (root: ParentNode) => void }).__clAttach?.(f.end.parentNode!)

      if (items.length && emptyRange) {
        emptyRange.dispose()
        for (const n of rangeNodes(emptyRange.start, emptyRange.end)) n.parentNode?.removeChild(n)
        reshaped()
        emptyRange = null
      } else if (!items.length && !emptyRange && empty) {
        // First in the list: rows still leaving (@transition) stay below it, so it doesn't jump once they go (#912 P7)
        const { first: start, last: end } = insertHtml(`<!--[e-->${rendering(() => empty.html(f.end))}<!--]-->`, f.start.nextSibling!)
        emptyRange = wireEmpty({ start: start as Comment, end: end as Comment })
      }
    }))
  })

  // #1301 P9: what wires a waiting row: an outer state its holes read (all of them; for `row.KEY === S` only those
  // with S's old and new value), an event inside one (on its way down, before the handlers are looked for), a change
  // to the list. Until then the server's HTML is right: the island's state is the server's.
  const lazy = row.lazy
  if (!lazy || !waiting.size) return
  let ready: unknown
  effect(() => { lazy.deps(); ready && untrack(wakeAll); ready = 1 })
  for (const [s, k] of lazy.sel) {
    let was = untrack(() => s.get())
    effect(() => { const v = s.get(); untrack(() => waiting.forEach((r) => { const x = k(r.item.get()); if (x === v || x === was) wake(r) })); was = v })
  }
  const p = f.start.parentNode
  const find = (e: Event) => {
    let n = e.target as Node | null
    while (n && n.parentNode != p) n = n.parentNode
    // back to the row's start marker: the nearest one, waiting or wired (a wired row's wakes no other)
    for (; n && !(n.nodeType == 8 && (n as Comment).data.startsWith('[r')); n = n.previousSibling);
    n && wake(waiting.get(n))
  }
  // passive: it never cancels, so a wheel or touch listener here doesn't hold up scrolling
  for (const t of lazy.on) root.addEventListener(t, find, { capture: true, passive: true })
  onDispose(() => { for (const t of lazy.on) root.removeEventListener(t, find, true) })
}

/** @internal What the compiler says wires a @for row's server copy later (#1301 P9): see forBlock. */
export type Lazy = { on: string[]; deps: () => void; sel: [ReadSignal<unknown>, (item: any) => unknown][] }

/** Keep exactly one text node between the hole's markers, set to `fn()`. @internal */
export function text(first: Hole, fn: () => unknown): void {
  for (const hole of [first, ...(first.more ?? [])]) effect(() => {
    const value = fn()
    const s = display(value)
    const first = hole.start.nextSibling
    if (first && first !== hole.end && first.nodeType === 3 && first.nextSibling === hole.end) {
      if ((first as Text).data !== s) (first as Text).data = s
      return
    }
    while (hole.start.nextSibling && hole.start.nextSibling !== hole.end) hole.start.nextSibling.remove()
    hole.end.before(document.createTextNode(s))
  })
}

type Handlers = ((e: Event, el: Element) => void)[]
// Per island, per event type: each marked element's handlers (#832: found through the element, not by checking every row).
const registry = new WeakMap<Element, Map<string, WeakMap<EventTarget, Handlers>>>()

/**
 * Register a handler for the elements marked `data-cl-e="index"` inside `ctx` (one, or each copy of a slot placed
 * twice).
 * One listener per island per event type; it goes along the event's path from the target to the island root, running
 * each element's handlers innermost first and stopping when one calls `stopPropagation()`. A handler that throws is
 * reported (`reportError`) and the rest still run. While an element's handlers run, `currentTarget` is that element.
 * @internal Compiled components call this; apps don't.
 */
export function on(ctx: Ctx, index: number, type: string, fn: (e: Event, el: Element) => void): void {
  const root = rootOf(ctx)
  // 'wheel.passive' (#832·10): its own listeners, passive, so a scroll starting in the island doesn't wait for them
  const [t, passive] = type.split('.')
  const els = allMarked(ctx, "e" + index)
  if (!els.length) return
  let types = registry.get(root)
  if (!types) registry.set(root, (types = new Map()))
  // One registry per type, passive or not (#1711 review): handlers run in path order whichever way they listen. a, p:
  // an ordinary, a passive root listener is in.
  let own = types.get(t!) as (WeakMap<EventTarget, Handlers> & { a?: 1; p?: 1 }) | undefined
  if (!own) types.set(t!, (own = new WeakMap()))
  const handlers = own
  const mode = passive ? 'p' : 'a'
  if (!own[mode]) {
    own[mode] = 1
    // Two listeners (#832): one catching events that don't bubble (focus, mouseenter, a default CustomEvent, media
    // events) on the way down, one for the rest as they bubble.
    const go = (e: Event) => {
      // The path as dispatched (#832): a handler that removes its own element (a row's delete button) doesn't cut off
      // the ones further out. An event that doesn't bubble (mouseenter, focus) is its target's alone. All of its
      // handlers' writes update the page once, after them (#1299): one batch.
      try {
        batch(() => {
          for (const at of e.bubbles ? e.composedPath() : [e.target!]) {
            // currentTarget is the element whose handlers run (#832 item 2), not the island, as it would be with a
            // listener of their own (and as check types it).
            Object.defineProperty(e, 'currentTarget', { value: at, configurable: true })
            // One element's handlers share its scope: once one disposes it, the list is empty and the rest don't run.
            for (const h of handlers.get(at) ?? []) try { h(e, at as Element) } catch (err) { reportError(err) }
            if (at === root || e.cancelBubble) break
          }
        })
      } finally {
        delete (e as { currentTarget?: EventTarget }).currentTarget // the island's again, for its other listeners
      }
    }
    for (const c of [0, 1]) root.addEventListener(t!, (e) => {
      // with ordinary handlers too, the ordinary listener runs them all: a passive one can't prevent for them
      if (e.bubbles == !!c || (passive && handlers.a)) return
      // One that doesn't bubble is caught here on its way down (#832·8): its handlers run at its target, after the
      // target's own listeners ([use], a widget), so a .stop there leaves those alone. Once; one the event never got
      // to (stopped further out) is taken away when its dispatch is over (#1711 review).
      if (e.bubbles) return go(e)
      const at = e.target!, run = (x: Event) => x == e && go(e)
      at.addEventListener(t!, run, { once: true, passive: !!passive })
      setTimeout(() => at.removeEventListener(t!, run))
    }, { capture: !!c, passive: !!passive })
  }
  // A handler runs in the scope it was wired in (#1299): what it creates (an effect, onDispose) ends with its island,
  // branch or row. ponytail: after an await it has none; a handler keeps scope()'s dispose for that.
  const o = currentOwner()
  // A .passive handler can't cancel the event, also when an ordinary listener runs it next to ordinary ones (#1711 review)
  const h = (e: Event, el: Element) => within(o, () => {
    if (passive) e.preventDefault = () => {}
    try { fn(e, el) } finally { delete (e as { preventDefault?: unknown }).preventDefault }
  })
  for (const el of els) {
    let list = handlers.get(el)
    if (!list) handlers.set(el, (list = []))
    list.push(h)
    onDispose(() => { const at = list.indexOf(h); if (at !== -1) list.splice(at, 1) }) // a removed branch or row stops listening
  }
}

/**
 * $values (#444): el's form's fields (el's, or its form's) as an object; a repeated name gives a list, and a
 * submit's button counts.
 * @internal Compiled handlers call this.
 */
export function values(el: Element, e?: Event): Record<string, unknown> {
  const form = el instanceof HTMLFormElement ? el : (el as HTMLInputElement).form ?? el.closest('form')
  if (!form) return {}
  const data = new FormData(form, (e as SubmitEvent | undefined)?.submitter)
  // own properties: a field named __proto__ stays a field
  return Object.fromEntries([...new Set(data.keys())].map((k) => {
    const all = data.getAll(k)
    return [k, all.length > 1 ? all : all[0]]
  }))
}

/**
 * [use]="behaviour" (#464): call each behaviour (one, or a list) with the element marked data-cl-u="index", once; a
 * function it returns runs when the branch, row or island goes.
 * @internal Compiled components call this.
 */
export function use(ctx: Ctx, index: number, get: () => unknown): void {
  // After the wiring around it (#550), if its element is still there.
  for (const el of allMarked(ctx, "u" + index)) afterWiring(() => {
    if (!el.isConnected) return
    for (const fn of [untrack(get)].flat()) {
      if (typeof fn !== 'function') continue
      const dispose = fn(el)
      if (typeof dispose === 'function') onDispose(dispose)
    }
  })
}

/** The element marked `data-cl-K="N"` in `ctx` (key `KN`): this island's (not a nested island's), and in a row, that row's. */
export function marked(ctx: Ctx, key: string): Element | undefined {
  return allMarked(ctx, key)[0]
}

// Every element marked so in `ctx`, found by the walk that finds its markers (#1301 P5): a stateless component placing
// a slot twice repeats its markers, and each copy gets the binding.
const allMarked = (ctx: Ctx, key: string): Element[] => scan(ctx).marks[key] ?? []

// Sets or removes an attribute; an unchanged one (at attach, as the server wrote it) isn't written again, which would
// reload an iframe or an image.
function put(el: Element, name: string, v: string | true | null): void {
  if (v === null) el.removeAttribute(name)
  // Through CSSOM, which a Content-Security-Policy doesn't govern, and always (at attach too): under a strict style-src
  // the server's style="" and setAttribute's are not applied (#898).
  // A form's style may be a control named so: the prototype's, then (an SVG element's is its own).
  else if (name === 'style') ((el as HTMLElement).localName === 'form' ? Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'style')!.get!.call(el) : (el as HTMLElement).style).cssText = v === true ? '' : v
  // The prototype's: a form's own getAttribute may be a control named so
  else if (Element.prototype.getAttribute.call(el, name) !== (v === true ? '' : v)) el.setAttribute(name, v === true ? '' : v)
}

/** [style.x] (#831): each sets or removes only its own property, so others' ([use]'s) stay. @internal */
export function styleProps(ctx: Ctx, index: number, props: Record<string, () => unknown>): void {
  for (const el of allMarked(ctx, "a" + index)) {
    const s: CSSStyleDeclaration = (el as HTMLElement).localName === 'form' ? Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'style')!.get!.call(el) : (el as HTMLElement).style
    // As put(): a form's style may be a control; CSSOM applies the server's style under a strict style-src (#898)
    s.cssText = Element.prototype.getAttribute.call(el, 'style') ?? ''
    for (const k in props) effect(() => {
      const v = props[k]!()
      const t = String(v).replace(/\s*!important$/, '')
      v == null || v === false || v === '' ? s.removeProperty(k) : s.setProperty(k, t, t === String(v) ? '' : 'important')
    })
  }
}

/**
 * A reactive spread (#405): sets the attributes the object has, removes the ones it no longer has (only those it set:
 * never one written on the element, which `skip` lists). Dropped keys are dropped silently here; the server warns.
 * @internal
 */
export function spread(ctx: Ctx, index: number, fn: () => unknown, skip: readonly string[], tag?: string): void {
  for (const el of allMarked(ctx, "a" + index)) {
    let had = new Set<string>()
    let first = true
    effect(() => {
      const now = new Set<string>()
      const o = fn()
      // A textarea's value (#1910): its property, from the next change on (the server wrote it as its content)
      const text = tag == 'textarea' && !first && (o as { value?: unknown } | null)?.value
      if (text != null && text !== false && (el as HTMLTextAreaElement).value !== String(text)) (el as HTMLTextAreaElement).value = String(text)
      for (let [name, v] of spreadAttrs(o, skip, tag).set) {
        // An HTML element's attribute names are lowercase: `Title` then `title` is one attribute (#830 P7).
        if (el instanceof HTMLElement) name = name.toLowerCase()
        now.add(name)
        // value and checked set the property too, as [value] and [checked] do (#830 P6); not at attach, where a field
        // typed in or clicked before then keeps what the user did.
        field(el, name, v, v, first)
      }
      first = false
      for (const name of had) if (!now.has(name)) el.removeAttribute(name)
      had = now
    })
  }
}

/** Keep attribute `name` of the element marked `data-cl-a="index"` in `ctx` in sync with `fn()`. @internal */
export function attr(ctx: Ctx, index: number, name: string, fn: () => unknown, tag?: string): void {
  for (const el of allMarked(ctx, "a" + index)) attrOf(el, name, fn, tag)
}

function attrOf(el: Element, name: string, fn: () => unknown, tag?: string): void {
  let first = true
  effect(() => {
    const raw = fn()
    // At attach, a field already typed in (before the island's code loaded) keeps what was typed: the loader's
    // replayed input event then writes it to state. Its value differs from the one the server rendered.
    const typed = first && changed(el, name)
    first = false
    // <select multiple> bound to an array: each option selected when the array has its value.
    if (name === 'value' && Array.isArray(raw) && el.tagName === 'SELECT' && (el as HTMLSelectElement).multiple) {
      const values = raw.map(String) // option values are text: [1, 2] selects "1" and "2"
      for (const o of (el as HTMLSelectElement).options) o.selected = values.includes(o.value)
      return
    }
    field(el, name, attrValue(name, raw, tag), raw, typed)
  })
}

/** @internal Whether the user (or the browser's form restore) changed field `el`'s `name` from what the server rendered:
 * a typed text, a select's pick (#1907, #1908), a checkbox or radio clicked. */
export const changed = (el: Element, name: string): boolean => {
  const f = el as HTMLInputElement
  if (name === 'checked') return el.tagName === 'INPUT' && f.checked !== f.defaultChecked
  if (name !== 'value') return false
  if (el.tagName === 'SELECT') {
    // Against what it showed unpicked: the options with a selected attribute (their defaultSelected); a single select
    // shows the last of them, or with none its first enabled option
    const sel = el as HTMLSelectElement, os = [...sel.options]
    if (sel.multiple) return os.some((o) => o.selected !== o.hasAttribute('selected'))
    const i = os.findLastIndex((o) => o.hasAttribute('selected'))
    return sel.selectedIndex >= 0 && sel.selectedIndex !== (i >= 0 ? i : os.findIndex((o) => !o.disabled))
  }
  return el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && f.type !== 'checkbox' && f.type !== 'radio') ? f.value !== f.defaultValue
    : el.tagName === 'INPUT' && f.checked !== f.defaultChecked // a checkbox or radio bound by [(value)]: its checked
}

/** Attribute `name` set to `v`; a form field shows its property once someone has typed or clicked in it, not the
 * attribute, so `value` and `checked` set both (but not when `kept`: what the user did before attach stays). */
function field(el: Element, name: string, v: string | true | null, raw: unknown, kept: boolean): void {
  put(el, name, v)
  if (kept) return
  if (name === 'value' && 'value' in el) {
    const f = el as HTMLInputElement
    const next = v === null || v === true ? '' : v
    // A field showing the same number keeps what was typed ("1.0" isn't rewritten to "1" mid-typing), and one being
    // typed in showing the same text but for spaces around it too ([(value.trim)], #833·8: a space between words stays).
    // + '': a <progress> or <meter> value is a number.
    if (f.value !== next && !((f.value + '').trim() == next && f == document.activeElement) && !(typeof raw == 'number' && f.value !== '' && Number(f.value) === raw)) f.value = next
  }
  if (name === 'checked' && 'checked' in el) (el as HTMLInputElement).checked = v !== null
}

/**
 * Keep property `name` of the element marked `data-cl-a="index"` in sync with `fn()` (#831): one its attribute
 * doesn't control (`indeterminate`, an option's `selected` once picked, a media element's `muted`). On a custom
 * element (`custom`) only an object or a function is a property; any other value stays an attribute.
 * @internal Compiled components call this; apps don't.
 */
export function prop(ctx: Ctx, index: number, name: string, fn: () => unknown, custom?: 1): void {
  for (const el of allMarked(ctx, "a" + index)) effect(() => {
    const v = fn()
    if (!custom || (v !== null && typeof v === 'object') || typeof v === 'function') (el as unknown as Record<string, unknown>)[name] = v
    else put(el, name, attrValue(name, v, el.localName))
  })
}

/**
 * A @model input: writing it asks the parent island to update its state (a bubbling, cancelable cl:model event from
 * the island) and keeps the value itself meanwhile (a top-level island's is its own). New props from the parent set
 * it with own().
 * @internal Compiled components call this; apps don't.
 */
export function modelInput<T>(root: Element, name: string, initial: T, o: { get?: (v: T) => T; set?: (v: T) => T } = {}): Signal<T> & { own(value: T): void } {
  const value = state(initial)
  // #833: follow the prop only when the JSON the parent sent changes
  const sent = () => JSON.stringify(JSON.parse(root.getAttribute('p') ?? '{}')[name])
  let was = sent()
  return {
    initial,
    // defModel(() => d, { get, set }) (#833·8): what's kept is set(next), here and in the parent; it's read through get.
    // A set that throws writes nothing.
    get: o.get ? () => o.get!(value.get()) : value.get,
    own(next) { if (was !== (was = sent())) value.set(next) },
    // It keeps what it wrote whether or not a parent takes it: the parent's new props come after the event's handlers
    // (one batch, #1299), and a second write in the same handler reads this one. The parent's props then win. Its own
    // batch too, for a write with none running (after an await, #1311 review): the parent's answer comes after it.
    set(next) {
      if (o.set) next = o.set(next)
      batch(() => {
        root.dispatchEvent(new CustomEvent('cl:model', { detail: { name, value: next }, bubbles: true, cancelable: true }))
        value.set(next)
      })
    },
  }
}

/**
 * emit() in a component that declares @event (#442): a cancelable cl:event from the island to its parent's listener.
 * False when the parent cancelled it ($info.cancel()).
 * @internal Compiled components call this; apps don't.
 */
export function emit(root: Element, name: string, value: unknown, info: { reason?: string; event?: Event } = {}): boolean {
  return root.dispatchEvent(new CustomEvent('cl:event', { detail: { name, value, ...info }, bubbles: true, cancelable: true }))
}

// The @event names each child island declares (recorded when it attaches): those don't fall through as DOM events.
const declared = new WeakMap<Element, string[]>()
/** A component's attach() records its @event names. @internal */
export function declare(root: Element, names: string[]): void {
  declared.set(root, names)
}

/**
 * (name)="…" on a component in region `index`. A child island's emit('name', …) arrives here and goes no further
 * (#442); any other name is the DOM event, bubbling up from what the child renders (Vue's fallthrough), unless the
 * child island declares it. @internal
 */
export function listen(ctx: Ctx, index: number, name: string, handler: (value: unknown, info: { reason?: string; event?: Event; cancel(): void }) => void, bound?: string): void {
  // The bound component's island (by its c name): only its emit() is this listener's, and only its contract decides
  // whether a DOM event is one it sends itself. A wrapper that declares nothing gets the DOM event.
  const isBound = (el: Element) => !bound || el.getAttribute('c') === bound
  fromChild(ctx, index, 'cl:event', name, (event, detail) => {
    const { value, reason, event: cause } = detail as { value: unknown; reason?: string; event?: Event }
    handler(value, { reason, event: cause, cancel: () => event.preventDefault() })
  }, (from) => isBound(from as Element))
  const r = scan(ctx).regions[index]
  if (!r) return
  const host = r.start.parentNode!
  // Events that don't bubble (#825-5): focus and blur as focusin and focusout (any element it renders), and the
  // mouse/pointer enter and leave in capture, for the component's own top-level nodes only (a child island's
  // <cl-island>, display: contents, is entered with its root). Not dragenter/dragleave: they bubble.
  const type = name === 'focus' ? 'focusin' : name === 'blur' ? 'focusout' : name
  const capture = /[er](enter|leave)$/.test(name)
  const dom = (event: Event) => {
    const from = event.target as Node
    if (!(r.start.compareDocumentPosition(from) & 4) || !(r.end.compareDocumentPosition(from) & 2) || capture && from.parentNode !== host) return
    // The bound island between the target and here: not attached yet, it replays the event once it is (its emit()
    // decides then); declaring this name, it sends it as its own event.
    for (let n: Node | null = from; n && n !== host; n = n.parentNode) {
      if ((n as Element).localName === 'cl-island' && isBound(n as Element) && (!(n as Element).hasAttribute('data-cl-ready') || declared.get(n as Element)?.includes(name))) return
    }
    handler(event, { event, cancel: () => event.preventDefault() })
  }
  host.addEventListener(type, dom, capture)
  onDispose(() => host.removeEventListener(type, dom, capture))
}

/** Listen for `type` from the child island bound in region `index` only (not one nested in it), named `name`. */
function fromChild(ctx: Ctx, index: number, type: string, name: string, take: (event: Event, detail: unknown) => void, accept: (from: Node) => boolean = () => true): void {
  const r = scan(ctx).regions[index]
  if (!r) return
  const host = r.start.parentNode!
  const listen = (event: Event) => {
    const detail = (event as CustomEvent<{ name: string }>).detail
    const from = event.target as Node
    // Only from inside this region: 4 = the target follows the start marker, 2 = it precedes the end marker.
    if (detail.name !== name || !(r.start.compareDocumentPosition(from) & 4) || !(r.end.compareDocumentPosition(from) & 2)) return
    // Only the island this region binds (#864): one in its slot content (tabs in tabs) keeps its own.
    if (from.parentNode !== host || !accept(from)) return
    event.stopPropagation()
    take(event, detail)
  }
  host.addEventListener(type, listen)
  onDispose(() => host.removeEventListener(type, listen))
}

/** [(name)]="…" on a child island in region `index`: the child's writes to its @model name arrive here. @internal */
export function model(ctx: Ctx, index: number, name: string, set: (value: unknown) => void): void {
  fromChild(ctx, index, 'cl:model', name, (event, detail) => {
    event.preventDefault() // taken: the child's value follows the parent's state
    set((detail as { value: unknown }).value)
  })
}

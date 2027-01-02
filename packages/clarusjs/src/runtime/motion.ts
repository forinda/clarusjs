// clarusjs/motion: the browser side of `@transition (name, options) { @if … }` (motion phase 2). An @if block of its
// own, so only islands that use @transition load this: dom.ts's block() stays as it is. Vue's contract (classes
// `<name>-enter-from/-active/-to`, `-leave-…`, modes, appear, duration, hooks); the end of a transition is read from
// the element's animations (getAnimations), capped by a timeout.
import { blocks, detached, forBlock, hasIsland, insertHtml, owner, refocus, reshaped, type Ctx } from './dom.ts'
import type { Signal } from './signals.ts'
import { effect, later, onDispose, untrack } from './signals.ts'

/**
 * What `@transition (name, options)` takes after the name.
 * @example
 * <script>
 *   const slide = { mode: 'out-in', duration: { enter: 200, leave: 150 } }
 * </script>
 * @transition ('slide', slide) { @if (step === 1) { <p>One</p> } @else { <p>Two</p> } }
 * @stability stable
 * @see https://clarusjs.com/guide/animations#transition
 */
export type TransitionOptions = {
  /** Default: the old branch leaves while the new one enters. `out-in`: the new one comes once the old one is gone. `in-out`: the new one enters first, then the old one leaves. */
  mode?: 'out-in' | 'in-out'
  /** Run enter on the branch the server rendered, when the island attaches. */
  appear?: boolean
  /** Milliseconds to wait instead of the element's animations (Vue's `:duration`). Not waited under reduced motion. */
  duration?: number | { enter?: number; leave?: number }
  /** `false`: no classes, only the hooks. */
  css?: false
  onBeforeEnter?(el: Element): void
  /** With a second parameter, the enter waits until `done()` is called. */
  onEnter?(el: Element, done: () => void): void
  onAfterEnter?(el: Element): void
  /** The branch changed while this element was still entering: it leaves from where it is. */
  onEnterCancelled?(el: Element): void
  onBeforeLeave?(el: Element): void
  /** With a second parameter, the leave waits until `done()` is called. */
  onLeave?(el: Element, done: () => void): void
  onAfterLeave?(el: Element): void
}

type Branch = { html: (at: Node) => string; wire: () => void }
const failed = (err: unknown) => console.error('[clarusjs] a @transition hook failed', err)
type Dir = 'enter' | 'leave'

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
/** `wait`, or `ms` if that comes first; the timer is cleared either way, so none is left pending. */
const capped = async (wait: Promise<unknown>, ms: number): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { await Promise.race([wait, new Promise<void>((done) => (timer = setTimeout(done, ms)))]) } finally { clearTimeout(timer) }
}
// Vue's timing: the -from class is in place for one painted frame before -to replaces it. One wait for everything that
// asks in the same turn (a list update's rows): browsers run microtasks after each frame callback, so waits of their
// own would each read the animations alone (#912 review).
let frame: Promise<void> | null = null
const nextFrame = () => frame ??= (queueMicrotask(() => (frame = null)), new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(done as () => void))))

// The animations running in each waiting element and its subtree, read with one document.getAnimations() for all the
// elements waiting in a microtask (#912): an element's getAnimations() costs O(running animations) in Chromium, so one
// per row made a list update quadratic.
let queue: [Element, (found: Animation[]) => void][] | null = null
const animations = (el: Element) => new Promise<Animation[]>((done) => {
  if (!queue) {
    queue = []
    queueMicrotask(() => {
      const q = queue!
      queue = null
      const found = new Map(q.map(([e]) => [e, [] as Animation[]]))
      for (const a of document.getAnimations()) {
        // An infinite one (a spinner inside the branch) never ends: waiting for it would hold the branch 5 s (#909).
        if (a.effect?.getComputedTiming().endTime === Infinity) continue
        for (let t = (a.effect as KeyframeEffect | null)?.target ?? null; t; t = t.parentElement) found.get(t)?.push(a)
      }
      for (const [e, f] of q) f(found.get(e)!)
    })
  }
  queue.push([el, done])
})
const settled = async (el: Element) => Promise.allSettled((await animations(el)).map((a) => a.finished))
// One forced reflow for all the leaves started in a microtask, not one each (#912).
let reflowing = false
const reflow = () => { if (!reflowing) { reflowing = true; queueMicrotask(() => { reflowing = false; void document.body.offsetHeight }) } }

/** The loader's pass over `parent`: islands that left it are disposed. */
const reattach = (parent: ParentNode | null | undefined) => { if (parent) (globalThis as { __clAttach?: (root: ParentNode) => void }).__clAttach?.(parent) }

/** The elements a branch's top-level nodes animate: a <cl-island> (display: contents) stands for its element children. */
function targets(nodes: Node[]): Element[] {
  return nodes.flatMap((n) => (n.nodeType !== 1 ? [] : (n as Element).localName === 'cl-island' ? targets([...(n as Element).children]) : [n as Element]))
}

/** The nodes between `start` and `end`, both excluded. */
function between(start: Node, end: Node): Node[] {
  const out: Node[] = []
  for (let n = start.nextSibling; n && n !== end; n = n.nextSibling) out.push(n)
  return out
}

/**
 * One element's enter or leave. Resolves when it's done; `cancel()` (an enter interrupted) ends it early, with the
 * classes taken off.
 */
function run(el: Element, dir: Dir, name: string, o: TransitionOptions, appear?: unknown): { done: Promise<void>; cancel(): void } {
  const ms = typeof o.duration === 'number' ? o.duration : o.duration?.[dir]
  // An explicit duration isn't waited under reduced motion: its CSS doesn't start either, or it would be cut midway (#909)
  const quick = ms !== undefined && reduced()
  const css = o.css !== false && !quick
  const cls = (s: string) => `${name}-${dir}-${s}`
  const hook = (what: string) => (o as Record<string, ((el: Element, done: () => void) => void) | undefined>)[`on${what}`]
  let cancelled = false
  const clear = () => { if (css) el.classList.remove(cls('from'), cls('active'), cls('to')) }
  hook(dir === 'enter' ? 'BeforeEnter' : 'BeforeLeave')?.(el, () => {})
  if (css) el.classList.add(cls('from'))
  // A reflow, so the leave starts from the element's current style (Vue forces one too). On appear the element the
  // server rendered is shown already: the reflow puts it at its -from style at once, and -active comes only after it,
  // or a CSS transition would animate it toward -from and back (#909).
  if (dir === 'leave' || appear) reflow()
  if (css) appear ? queueMicrotask(() => cancelled || el.classList.add(cls('active'))) : el.classList.add(cls('active'))
  // The safety net: an animation that never ends (infinite, or never started) can't hold the element, and neither can
  // frames that don't come (a hidden tab, #1934): the cap counts from the start
  const end = Date.now() + Math.max(5000, 2 * (ms ?? 0))
  const done = (async () => {
    await capped(nextFrame(), end - Date.now())
    if (cancelled) return
    if (css) { el.classList.remove(cls('from')); el.classList.add(cls('to')) }
    const on = hook(dir === 'enter' ? 'Enter' : 'Leave')
    let wait: Promise<unknown>
    // #1933: a hook that throws is reported, and the enter or leave still ends (its classes off, the After hook run)
    try {
      if (on && on.length >= 2) wait = new Promise<void>((resolve) => on(el, resolve)).catch(failed)
      else {
        on?.(el, () => {})
        // An explicit duration replaces the animations; under reduced motion (quick) no CSS ran, so nothing is waited for.
        wait = ms !== undefined && !quick ? sleep(ms) : css ? settled(el) : Promise.resolve()
      }
    } catch (err) { failed(err); wait = Promise.resolve() }
    await capped(wait, end - Date.now())
    if (cancelled) return
    clear()
    hook(dir === 'enter' ? 'AfterEnter' : 'AfterLeave')?.(el, () => {})
  })()
  return {
    done,
    cancel() {
      if (cancelled) return
      cancelled = true
      clear()
      // a hook that throws is reported: what cancels it (a leave, a recycled row) still goes on
      if (dir === 'enter') try { hook('EnterCancelled')?.(el, () => {}) } catch (err) { failed(err) }
    },
  }
}

// A leaving node (an app sets [inert] too: #1224).
type Gone = { __cl_gone?: 1 }

/**
 * Make leaving nodes no longer the island's: their markers and data-cl-* attributes go (so the island's scans and a
 * re-wire can't find them), they can't be focused or clicked, and child islands that never attached stay unattached.
 */
function neutralise(nodes: Node[], island: Element): void {
  for (const node of nodes) {
    if (node.nodeType !== 1) continue
    const el = node as Element
    // Only what the outer island owns (owner(): a child island's own markers are its, and a running child still
    // updates its blocks during the leave; content the outer island passed into a child's slot is the outer's).
    // The slot markers themselves ([s, ]s) are the child's structure: kept.
    const comments: Node[] = []
    const elements: Element[] = [el]
    const walker = document.createTreeWalker(el, 129) // elements and comments
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 8) { if ((n as Comment).data !== '[s' && (n as Comment).data !== ']s' && owner(n) === island) comments.push(n) }
      else elements.push(n as Element)
    }
    for (const c of comments) c.parentNode!.removeChild(c)
    for (const e of elements) {
      if (owner(e) === island) for (const a of [...e.attributes]) if (a.name.startsWith('data-cl-') && a.name !== 'data-cl-ready' && a.name !== 'data-cl-error') e.removeAttribute(a.name)
      // The next insert would attach an island that hasn't yet (idle, visible, interaction): it's leaving.
      if (e.localName === 'cl-island' && !e.hasAttribute('data-cl-error')) e.setAttribute('data-cl-ready', '')
    }
    el.setAttribute('inert', '')
    el.setAttribute('aria-hidden', 'true')
    // For hot.ts (the loader goes by data-cl-ready, set above)
    ;(el as Element & Gone).__cl_gone = 1
  }
  // No reshaped(): the comments taken out are never slot markers ([s, ]s), so the slot counts kept so far still hold.
  // A list update keeps them across all its leaving rows; dropping them per row walked the list once per row (#911).
}

/**
 * Enter and leave for a block's nodes, shared by @if and @for: `entering` holds each entering element's cancel, so a
 * leave stops it first.
 */
function motions(name: string, o: TransitionOptions) {
  const entering = new Map<Element, () => void>()
  return {
    entering,
    /** `appear`: the nodes are the server's, shown already. */
    enter: (nodes: Node[], appear?: unknown) => Promise.all(targets(nodes).map(async (el) => {
      try {
        const r = run(el, 'enter', name, o, appear)
        entering.set(el, r.cancel)
        await r.done
      } catch (err) { failed(err) } finally { entering.delete(el) }
    })),
    /** Elements leave, then go (their text and markers went already). */
    leave: (nodes: Node[]) => {
      const elements = nodes.filter((n) => n.nodeType === 1) as Element[]
      const parent = elements[0]?.parentNode
      return Promise.all(elements.map(async (top) => {
        const els = targets([top])
        for (const el of els) entering.get(el)?.()
        // A hook that throws is reported; the element still goes, and out-in still inserts what comes next.
        try { await Promise.all(els.map((el) => run(el, 'leave', name, o).done)) } catch (err) { failed(err) }
        top.remove()
      })).then(() => reattach(parent)) // child islands that left are disposed by the loader's next pass: one for all
    },
  }
}

/**
 * The @if block of `@transition (name, options) { @if … }`: as dom.ts's block(), with enter and leave transitions.
 * @internal Compiled components call this; apps don't.
 */
export function transitionBlock(ctx: Ctx, index: number, which: () => number, branches: Branch[], name: string, options?: TransitionOptions): void {
  const b = blocks(ctx)[index]
  if (!b) return
  const o = options ?? {}
  let current = b.k
  let live: Node[] = between(b.start, b.end)
  let dispose: (() => void) | null = null
  let alive = true
  let first = true
  let holding = false // out-in: an insert waits for the leave to end
  const { entering, enter, leave: out } = motions(name, o)
  // Each branch's copy still leaving: gone at once when that branch comes back, as Vue does (#909: fast toggling
  // stacked up to 21 copies).
  const gone: Node[][] = []
  onDispose(() => { alive = false; dispose?.() })

  // gone: the branch's entry in `gone` keeps nothing alive (#909 review)
  // (#1934: a copy removed meanwhile, its branch back, runs no leave hooks)
  const leave = (nodes: Node[]) => out(nodes.filter((n) => n.isConnected)).then(() => { nodes.length = 0 })
  const insert = (k: number, animate = true): Promise<unknown> => {
    if (!alive || k < 0) return Promise.resolve()
    for (const n of gone[k] ?? []) n.parentNode?.removeChild(n)
    const { first: from, last } = insertHtml(branches[k]!.html(b.end), b.end)
    live = from && last ? between(from.previousSibling ?? b.start, last.nextSibling ?? b.end) : []
    dispose = detached(() => branches[k]!.wire())
    return animate ? enter(live) : Promise.resolve()
  }

  effect(() => {
    const k = which()
    untrack(() => {
      if (first) {
        first = false
        // The browser's state picks another branch than the server rendered (HMR carrying state over, a state restored
        // in the browser): swapped at once, as block() does, then entered only with appear.
        if (k !== current) {
          // a child island in the server's branch is released by the loader's hook, whatever comes instead (#1346 review)
          const held = live.some(hasIsland)
          for (const n of live) n.parentNode?.removeChild(n)
          reshaped()
          live = []
          current = k
          void insert(k, o.appear === true)
          if (held) reattach(b.end.parentNode)
          return
        }
        if (k >= 0) {
          dispose = detached(() => branches[k]!.wire())
          if (o.appear) void enter(live, 1)
        }
        return
      }
      if (k === current) return
      gone[current] = live
      current = k
      // The old branch: unwired and neutralised now (two live copies would share marker numbers), animated out.
      dispose?.()
      dispose = null
      const old = live
      live = []
      neutralise(old, 'root' in ctx ? ctx.root : ctx)
      // Now, whatever the mode: its text goes, and an enter it was still running stops (in-out leaves it only later).
      for (const n of old) if (n.nodeType !== 1) n.parentNode?.removeChild(n)
      reshaped()
      for (const el of targets(old)) entering.get(el)?.()
      // Focus leaves now, not after the leave: to what follows the block (the next branch isn't in yet in any mode)
      refocus(b.start, old.some((n) => n.contains(document.activeElement)))
      if (o.mode === 'out-in') {
        const leaving = leave(old)
        if (holding) return
        holding = true
        // Wired as if in this run (#1559 review): its bindings update after this effect, which may remove it first.
        void leaving.then(later(() => { holding = false; void insert(current) }))
      } else if (o.mode === 'in-out') {
        void insert(k).then(() => leave(old))
      } else {
        void leave(old)
        void insert(k)
      }
    })
  })
}

/** A row's template, as the compiler passes it to forBlock. */
/** A @for row's parts, as the compiler writes them for transitionFor(). @internal Compiled components use it; apps don't. */
export type RowParts = { html: (item: any, i: number, list: unknown[]) => string; wire: (ctx: Ctx, item: Signal<any>, index: Signal<number>, count: Signal<number>) => void }

/**
 * The @for block of `@transition (name, options) { @for … }`: dom.ts's forBlock(), with rows entering and leaving
 * with the classes, and rows that move sliding into place (FLIP: measured before and after the update, put back with
 * an inverse transform, then `<name>-move` and the transform off, so its CSS transition animates the move).
 * @internal Compiled components call this; apps don't.
 */
export function transitionFor(ctx: Ctx, index: number, list: () => unknown, keyOf: (item: any, i: number) => unknown, row: RowParts, empty: { html: () => string; wire: (ctx: Ctx) => void } | null, name: string, options?: TransitionOptions): void {
  const o = options ?? {}
  const island = 'root' in ctx ? ctx.root : ctx
  const { entering, enter, leave } = motions(name, o)
  // Each key's row still leaving: gone at once when the key comes back, so it never shows twice (#912 P4; as
  // transitionBlock's branches, #909).
  const leaving = new Map<unknown, Node[]>()
  // Rows entering in this update, counted for --cl-enter (#912 P5): a stagger by $index would delay a row appended to a
  // long list by the whole list
  let entered = 0
  // Rows inside an element with data-cl-still come and go at once, and nothing slides (#912 P6): a virtual list sets
  // it while it swaps the rows in view, which are recycled, not added or removed.
  const still = (n?: Node | null) => n?.parentElement?.closest('[data-cl-still]')
  forBlock(ctx, index, list, keyOf, row, empty, {
    in(nodes, initial, key) {
      for (const n of leaving.get(key) ?? []) (n as ChildNode).remove()
      if ((initial && !o.appear) || still(nodes[0])) return
      for (const n of nodes) (n as HTMLElement).style?.setProperty('--cl-enter', '' + entered)
      entered++
      // the row's place in the stagger, gone once it's in (#1934): not left on the row's inline style
      void enter(nodes, initial).then(() => { for (const n of nodes) (n as HTMLElement).style?.removeProperty('--cl-enter') })
    },
    out(nodes, key) {
      if (still(nodes[0])) {
        const parent = nodes[0]!.parentNode
        // a row still entering stops entering, as one that leaves does (its hooks never run on a detached element)
        for (const el of targets(nodes)) entering.get(el)?.()
        for (const n of nodes) (n as ChildNode).remove()
        return reattach(parent)
      }
      neutralise(nodes, island)
      // The row's markers and text go now; its elements leave, then go.
      for (const n of nodes) if (n.nodeType !== 1) n.parentNode?.removeChild(n)
      leaving.set(key, nodes)
      void leave(nodes).then(() => { if (leaving.get(key) === nodes) leaving.delete(key) })
      // No reshaped() per row: a row's top-level nodes are whole slot ranges, so the counts after it hold; forBlock
      // drops the counts once all its rows are out (#911).
    },
    frame(start, end, update) {
      entered = 0
      // Nothing slides under reduced motion: the rows take their places at once.
      if (reduced() || o.css === false || still(start)) return update()
      // Each row's place before the update; `top` is the row's top-level node, marked gone once the row leaves.
      const before = new Map<HTMLElement, [DOMRect, number, number, number, Element & Gone]>()
      for (const top of between(start, end) as (Element & Gone)[]) if (top.nodeType === 1 && !top.__cl_gone) for (const el of targets([top]) as HTMLElement[]) before.set(el, [el.getBoundingClientRect(), el.offsetLeft, el.offsetTop, el.offsetWidth, top])
      update()
      // Rows that left in this update are pinned where they were, out of the flow, so each leaves from its own place
      // and the rows after them slide up now, measured below (#912 P3; Svelte does this too). The width keeps its
      // text wrapped as it was (offsetWidth: its own, where the rect's is scaled by any transform above it); margin: 0,
      // as offsetTop is the border box's.
      // ponytail: table rows (<tr>) don't take position: absolute well; an opt-out option if someone needs one.
      for (const [el, [, x, y, w, top]] of before) if (top.__cl_gone) {
        el.style.cssText += `;position:absolute;margin:0;box-sizing:border-box;left:${x}px;top:${y}px;width:${w}px`
        before.delete(el)
      }
      // All the reads, then all the writes: a read after a write forces a layout (#912).
      const moved: [HTMLElement, number, number, string?, string?][] = []
      for (const [el, [was]] of before) {
        if (!el.isConnected) continue
        const now = el.getBoundingClientRect()
        if (was.left !== now.left || was.top !== now.top) moved.push([el, was.left - now.left, was.top - now.top])
      }
      if (!moved.length) return
      // The row's own inline transform and duration (#911·4): the inverse goes before its transform; both come back below
      for (const m of moved) {
        const s = m[0].style
        m.push(s.transform, s.transitionDuration)
        s.transform = `translate(${m[1]}px, ${m[2]}px) ${m[3] == 'none' ? '' : m[3]}` // none isn't one to keep (#1711 review)
        s.transitionDuration = '0s'
      }
      void document.body.offsetHeight // the inverse transforms take effect before the move starts
      const cls = `${name}-move`
      for (const m of moved) {
        const [el, , , t, d] = m
        el.classList.add(cls)
        el.style.transform = t!
        el.style.transitionDuration = d!
        // #912 P8: a move started while this one runs cancels its transition, ending the wait below: only the row's
        // latest move (its entry here) takes the class off, else the newer move would jump to its end.
        ;(el as { __cl_m?: object }).__cl_m = m
        void (async () => {
          await nextFrame()
          await capped(settled(el), 5000)
          if ((el as { __cl_m?: object }).__cl_m == m) el.classList.remove(cls)
        })()
      }
    },
  })
}

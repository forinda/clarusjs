// Island loader: finds <cl-island> elements, loads each one's chunk when its attach mode says so, calls attach(),
// and replays what the visitor did before that. Browser only.

import { changed, keepSlots, owner } from './dom.ts'
import { decode, parse, table } from './serialize.ts'
import { scope } from './signals.ts'

type IslandModule = { attach(root: Element, props: Record<string, unknown>, state?: Record<string, unknown>): void | ((props: Record<string, unknown>) => void); ready?(root: Element, load: Load): Promise<void> }
type Load = (src: string) => Promise<IslandModule>

// Islands scheduled or loading. `data-cl-ready` is set only after attach() succeeds.
const loading = new WeakSet<Element>()
// Islands attaching now (attach="load"), so an island holding them waits for them (#465): content it re-renders
// inside them reads what they provide.
const pending = new WeakMap<Element, Promise<1 | void>>()

/** Does `inner` hold content of `el` in one of its slot ranges? */
function holds(inner: Element, el: Element): true | void {
  const walker = document.createTreeWalker(inner, 128) // comments
  for (let n; (n = walker.nextNode()); ) if ((n as Comment).data === '[s' && owner(n.nextSibling!) === el) return true
}
const updates = new WeakMap<Element, (props: Record<string, unknown>) => void>()
// Each attached island's disposer: everything its attach() wired (effects, listeners) is released by it.
const attached = new Map<Element, () => void>()
// Each island root's attributes as the server last rendered them: a re-render's changes (the parent's passed
// attributes) are applied to the kept root; ones its own state drives render the same and are left to it.
const rendered = new WeakMap<Element, Map<string, string>>()
const rootAttrs = (island: Element) => new Map([...(island.firstElementChild?.attributes ?? [])].filter((a) => !a.name.startsWith('data-cl-')).map((a) => [a.name, a.value]))

// Resolved against the page, as the origin check resolves it (import() alone would resolve against this module).
let lastLoad: Load = (src) => (src = new URL(src, location.href).href, import(/* @vite-ignore */ src))

// Events recorded until an island attaches, then replayed. Clicks and submits are held back (no navigation, no
// form post) so the island can handle them once it is ready. The rule for a held one: it happens once, after attach,
// on its real target. Listeners outside the island don't see the original (stopped at the island, which records in
// the capture phase: only capture listeners above it see both); they see the replay. A child island attached first
// sends its events and model writes again to it (#833): not held, the child keeps a model value meanwhile.
const REPLAY = ['click', 'submit', 'input', 'change', 'keydown', 'cl:event', 'cl:model'] as const
const HOLD = new Set(['click', 'submit'])
// What counts as using an island, for attach="interaction".
const INTERACTION = ['pointerdown', 'keydown', 'focusin', 'input', 'click', 'submit']

type Recorded = { target: Element; e: Event }

/** Record events aimed at this island (not at an island nested in it) until stop() is called. */
function record(el: Element): { events: Recorded[]; stop(): void } {
  const events: Recorded[] = []
  const listener = (e: Event) => {
    const target = e.target as Element | null
    if (!target || owner(target) !== el) return
    if (HOLD.has(e.type)) {
      // Only what the island handles waits for it (#834): a plain link goes now, and isn't replayed (it would go twice).
      // Still a use, for attach="interaction" (schedule()).
      if (!el.contains(target.closest('[data-cl-e],[data-cl-u],form'))) return
      e.preventDefault(), e.stopPropagation()
    }
    events.push({ target, e })
  }
  for (const type of REPLAY) el.addEventListener(type, listener, true)
  return { events, stop: () => { for (const type of REPLAY) el.removeEventListener(type, listener, true) } }
}

/** Stop recording, then do again what the visitor did before the island attached (or failed to load). */
function replay(recorded: ReturnType<typeof record>): void {
  recorded.stop()
  for (const { target, e } of recorded.events) {
    if (!target.isConnected) continue
    if (e.type === 'submit') {
      // with its submitter, if still the form's
      const by = (e as SubmitEvent).submitter as HTMLButtonElement | null
      ;(target as HTMLFormElement).requestSubmit(by?.form == target ? by : null)
    }
    // A copy of the event (its key, its pointer position and modifier keys) on its own target: an icon's <path> too
    // (#1024), so a (click.self) on its button doesn't run. A click's activation still follows: the link navigates,
    // the submit button submits.
    else target.dispatchEvent(new (e.constructor as typeof Event)(e.type, e))
  }
}

/** Run `go` when the island's attach mode (`a` attribute) says: now, when idle, when visible, or on first use. */
function schedule(el: Element, go: () => void): void {
  const mode = el.getAttribute('a') ?? 'load'
  if (mode === 'idle') {
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => number }).requestIdleCallback
    // At most 2 s later (#1971): a page that is never idle (an animation, a busy main thread) still attaches it
    if (idle) idle(go, { timeout: 2000 })
    else setTimeout(go, 200)
  } else if (mode === 'visible' && typeof IntersectionObserver === 'function') {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { io.disconnect(); go() }
    })
    // <cl-island> is display: contents (no box: it never intersects), so watch what it holds.
    const targets = el.children.length ? [...el.children] : [el.parentElement ?? el]
    for (const target of targets) io.observe(target)
  } else if (mode === 'interaction') {
    const start = () => { for (const type of INTERACTION) el.removeEventListener(type, start, true); go() }
    for (const type of INTERACTION) el.addEventListener(type, start, true)
  } else {
    go()
  }
}

async function attachOne(el: Element, load: Load, recorded: ReturnType<typeof record>): Promise<1 | void> {
  let mod: IslandModule
  let props: Record<string, unknown>
  let state: Record<string, unknown> | undefined
  try {
    // Only from this page's origin or the loader's own (an asset origin): an injected <cl-island> can't import a module
    // from another site or a data: URL (an opaque origin, "null", is never trusted: a sandboxed page has one too).
    const src = el.getAttribute('src')!, origin = (url: string) => new URL(url, location.href).origin, o = origin(src)
    if (o == 'null' || o != location.origin && o != origin(import.meta.url)) throw src
    mod = await load(src)
    await mod.ready?.(el, load) // #1263: what it renders rows with
    // Waiting or loading while it started leaving (@transition marks it ready): it's going. Not [inert]: the app's (#1224).
    if (el.hasAttribute('data-cl-ready')) return
    // Islands in it holding its content attach first (#465): content it re-renders there reads what they provide. One
    // failing to load fails this one too (both retry). ponytail: later ones (idle, visible, interaction) aren't waited for.
    for (const inner of el.querySelectorAll('cl-island')) {
      if (!pending.has(inner) || !holds(inner, el)) continue
      if (await pending.get(inner)) throw 0 // it failed to load (even before its first await: a refused src)
    }
    // Read last: a parent may have passed new props meanwhile (#524).
    table((el as Held).__cl_t ?? rows) // the table of the page it came with
    props = parse(el.getAttribute('p') ?? '{}') as Record<string, unknown>
    table((el as Held).__cl_ts ?? (el as Held).__cl_t ?? rows) // its state, kept from the page it came with
    const s = el.getAttribute('s')
    state = s === null ? undefined : (parse(s) as Record<string, unknown>)
  } catch (err) {
    loading.delete(el) // network or parse failure: the next attachAll() retries
    console.error(`[clarusjs] island "${el.getAttribute('c')}" failed to load`, err)
    // Online, a module that won't load is most likely one a deploy removed, this tab being from before it (#923): the
    // page reloads, to the new build, once per URL per tab session (a chunk really missing doesn't loop). Not over
    // what goes on natively: a submit or a click in a form (its target is in one), or in a link, is replayed.
    // Only for an island still on the page and not leaving it (#1711 review: one a navigation took away, or one
    // @transition is animating out, marked ready, isn't this page's: it's going, recording stopped), and with its
    // recording stopped first, so a reload a beforeunload handler cancels leaves the native fallback working. Each URL
    // is remembered on its own key.
    // ponytail: a guess from TypeError + online (browsers don't say 404); a build id per chunk would know.
    const k = 'cl-reload ' + location.href
    if (el.hasAttribute('data-cl-ready')) return recorded.stop(), 1
    if (err instanceof TypeError && navigator.onLine && el.isConnected && !recorded.events.some((r) => r.target.closest('a[href],form')))
      try { if (!sessionStorage[k]) return (sessionStorage[k] = 1), recorded.stop(), location.reload(), 1 } catch {}
    replay(recorded) // no longer held: a link click or a form post happens as without the island (#923)
    return 1 // to islands it holds content for
  }
  // Taken out while it loaded (a swap, an @if, a row): not wired to detached DOM; put back, the next attachAll retries.
  if (!el.isConnected) return recorded.stop(), void loading.delete(el)
  try {
    rendered.set(el, rootAttrs(el))
    attached.set(el, scope(() => {
      // An island with inputs returns how to update them: kept for a parent island that passes new props.
      const update = keepSlots(() => mod.attach(el, props, state)) // openSlots counts kept while it wires (dom.ts)
      if (typeof update === 'function') updates.set(el, update)
    }))
    el.setAttribute('data-cl-ready', '')
  } catch (err) {
    el.setAttribute('data-cl-error', '') // attach may have wired some listeners already: never retry
    console.error(`[clarusjs] island "${el.getAttribute('c')}" failed to attach`, err)
  } finally {
    loading.delete(el)
  }
  recorded.stop()
  // Fields filled before attach with no input to replay (form restore, autofill: the value differs from the
  // server's) send one now, before a replayed submit reads state; a field typed in gets its recorded input, once.
  // A select, checkbox or radio restored (#1908) sends a change, as a pick does; a radio only the one now checked: its
  // change writes its value whatever its state.
  if (el.hasAttribute('data-cl-ready')) for (const f of el.querySelectorAll<HTMLInputElement>('input,textarea,select')) {
    const ticked = f.type === 'checkbox' || f.type === 'radio'
    const type = ticked || f.tagName === 'SELECT' ? 'change' : 'input'
    // the value check first: owner() walks siblings, too slow to run for every row's field
    if (changed(f, ticked ? 'checked' : 'value') && !(f.type === 'radio' && !f.checked) && owner(f) === el && !recorded.events.some((r) => r.target === f && r.e.type === type)) f.dispatchEvent(new Event(type, { bubbles: true }))
  }
  replay(recorded) // attached, or failed to: either way, what was held back happens now (#923)
}

// #837 P1: the page data block island props refer to. Only the server's (a script, the last one: it comes after the
// content, so an element of the page's own with its id can't stand in for it). A page without one has no table; a
// fragment's (`keep`, for the islands kept across its swap) only when it has one. One that isn't JSON is reported.
// Its sent stores (#836 P2: a store made from now on starts from the page's value) and cache seeds (#838 P4, timed as
// they arrive, by this clock: clarusjs/fetch applies them on its next look-up) are decoded once the table is in.
let block: Element | undefined
let rows: unknown[] = [] // its table
// The table each island came with: one that attaches later (idle, visible, interaction) outside a swapped region reads
// its own page's, not the next one's
type Held = Element & { __cl_t?: unknown[]; __cl_ts?: unknown[] }
const data = (doc: Document, keep?: 1) => {
  const b = [...doc.querySelectorAll('script#cl-data')].pop()
  if (b == block || (keep && !b)) return
  block = b
  let r: { t?: unknown[]; s?: unknown; c?: unknown } = {}
  let t: unknown[] = []
  try {
    // the table first: the stores and seeds may refer to it
    if (b) ({ t = [], ...r } = JSON.parse(b.textContent!)), table(t), r = decode(r) as typeof r
  } catch (e) {
    r = {}, t = [] // not the right shape, or a value that can't be decoded: no page data
    reportError(e)
  }
  table(rows = t)
  Object.assign(globalThis, { __clSent: r.s, __clSeeds: r.c && { c: r.c, at: Date.now() } })
}

/**
 * Attach every island under `root` that isn't attached yet. Resolves once the islands that attach right away
 * (the default, attach="load") are done; idle, visible and interaction islands attach later on their own.
 */
export async function attachAll(root: ParentNode = document, load: Load = lastLoad): Promise<void> {
  lastLoad = load
  data(document)
  // Islands a navigation swap (or a re-render) took out of the document stop running: their effects and listeners
  // are released. Islands kept across a swap stay connected, so they keep running.
  // One whose cleanup throws doesn't stop the sweep: its error is reported (#1512 review).
  for (const [el, dispose] of attached) if (!el.isConnected) {
    attached.delete(el)
    try { dispose() } catch (x) { reportError(x) }
  }
  const islands = [...root.querySelectorAll('cl-island:not([data-cl-ready]):not([data-cl-error])')].filter((el) => !loading.has(el))
  const now: Promise<unknown>[] = []
  for (const el of islands) {
    loading.add(el)
    ;(el as Held).__cl_t ??= rows
    const recorded = record(el)
    if ((el.getAttribute('a') ?? 'load') === 'load') {
      const p = attachOne(el, load, recorded)
      pending.set(el, p)
      now.push(p)
    }
    else schedule(el, () => void attachOne(el, load, recorded))
  }
  await Promise.all(now)
}

/**
 * After a navigation (fragment swap or client render): focus moves to the new content, the #hash target, else an
 * [autofocus] field in what was swapped in, the region itself included (#905; not a disabled one, nor one in an element the navigator kept: `kept`, the router's 1 keeps none), else the page's <h1>, else <main>, so keyboard and screen reader users start there; and the new title is announced in a
 * polite live region. Done here rather than in the router and navigation scripts, which stay within 1 KB.
 */
function arrive(root: ParentNode, kept: 1 | Map<Element, unknown>): void {
  if ((globalThis as { __clStay?: boolean }).__clStay) return // navigate(…, { focus: false }): a search field keeps its focus (#802)
  let id = ''
  try { id = decodeURIComponent(location.hash.slice(1)) } catch {}
  // In this order: a selector list would return the first match in the document, such as a heading in the header.
  const target = ((id && document.getElementById(id)) || [...document.querySelectorAll('[autofocus]:not(:disabled)')].find((f) => root.contains(f) && ![...((kept as Map<Element, unknown>).keys?.() ?? [])].some((k) => k.contains(f))) || document.querySelector('main h1') || document.querySelector('h1') || document.querySelector('main')) as HTMLElement | null
  if (target) { // an HTML or SVG element: both take tabindex and focus()
    // Not natively focusable (a heading, <main>, an <a> without href, whose tabIndex still reads 0): tabindex -1.
    if (!target.matches('a[href],area[href],button,input,select,textarea,iframe,summary,[tabindex],[contenteditable]')) target.setAttribute('tabindex', '-1')
    // Without scrolling (#905): a focus scroll here stops the browser restoring the position on Back and Forward.
    target.focus({ preventScroll: true })
  }
  let live = document.getElementById('cl-live')
  if (!live) {
    live = document.createElement('p')
    live.id = 'cl-live'
    live.setAttribute('aria-live', 'polite')
    live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap'
    document.body.append(live)
  }
  // Set after a moment: a region that was just created (the router replaces <body>) must exist before it changes.
  const region = live
  const title = document.title // this page's: a later change within the 50 ms (a search's count) isn't announced
  region.textContent = ''
  setTimeout(() => { region.textContent = title }, 50)
}

// A parent island re-rendered this nested island with new props (`next`, not in the page): they go to it in place, so
// its DOM and state are kept. False when it can't take them (not attached yet, or another component).
;(globalThis as { __clUpdate?: (el: Element, next: Element) => boolean }).__clUpdate = (el, next) => {
  const update = updates.get(el)
  // The same component: the same name and the same source (two panel.tscl files share a name). An attached island
  // without inputs has nothing to update (#465: re-rendered because the content it holds changed, which its parent
  // wires in place).
  if (el.getAttribute('c') !== next.getAttribute('c') || el.getAttribute('src') !== next.getAttribute('src')) return false
  data(next.ownerDocument, 1) // a fragment's: its references are to its own table
  // its new props are the fragment's: taken here, or, refused, by the loader's retry (#1857 review: fragment navigation
  // leaves them on an island whose import failed)
  // its state stays (fragment navigation replaces p only), read through its own page's table
  ;(el as Held).__cl_ts ??= (el as Held).__cl_t
  ;(el as Held).__cl_t = rows
  // Not attached yet but on its way: it takes the new props and attaches with them (#524).
  if (!attached.has(el) && !loading.has(el)) return false
  const p = next.getAttribute('p') ?? '{}'
  el.setAttribute('p', p)
  // Its paths for the forms engine (data-cl-path-<model>) move with it: a row removed above shifts the indexes.
  for (const { name } of [...el.attributes]) if (name.startsWith('data-cl-path-')) el.removeAttribute(name)
  for (const { name, value } of [...next.attributes]) if (name.startsWith('data-cl-path-')) el.setAttribute(name, value)
  if (!attached.has(el)) {
    // And the markup rendered for them, which it adopts.
    el.replaceChildren(...next.childNodes)
    return true
  }
  const root = el.firstElementChild
  const before = rendered.get(el)
  const after = rootAttrs(next)
  if (root && before) {
    for (const [name, value] of after) if (before.get(name) !== value) root.setAttribute(name, value)
    for (const name of before.keys()) if (!after.has(name)) root.removeAttribute(name)
  }
  rendered.set(el, after)
  table(rows)
  update?.(parse(p) as Record<string, unknown>)
  return true
}

// Fragment navigation hands over the next page's data before its island modules load (#836 P2): see data()
;(globalThis as { __clData?: (doc: Document) => void }).__clData = (doc) => data(doc, 1)

// Islands inserted later (an @if branch, a @for row, a re-rendered child) are attached through this hook. The router
// and fragment navigation pass navigated = true after replacing the page, and wait for the returned promise: the
// islands that attach right away are attached before afterSwap and afterNavigate run.
;(globalThis as { __clAttach?: (root: ParentNode, navigated?: 1 | Map<Element, unknown>) => Promise<void> }).__clAttach = (root, navigated) => {
  const done = attachAll(root)
  if (navigated) arrive(root, navigated)
  return done
}


if (typeof document !== 'undefined') {
  // Islands never affect layout. Installed on the document (not in <head>), so it survives head swaps by the client
  // router; the server also writes it as a <style> for the first paint.
  const sheet = new CSSStyleSheet()
  sheet.replaceSync('cl-island{display:contents}')
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  attachAll()
}

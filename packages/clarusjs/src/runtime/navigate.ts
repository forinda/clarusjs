// Which navigations clarusjs takes over, in one place for the fragment navigator and the client router. Browser
// only. Each passes a picker: given the URL, it returns how to render that page, or nothing to leave it alone.

/** `gate()` is awaited right before the page changes the document: false means stop (a newer navigation won). */
/** A render throws a number under 500 (0, or the HTTP status) when the page is to load normally instead (not a failure, #904); a 5xx status is a failure, reported, then the page loads. */
/** `signal`: aborts when the navigation does (pass it to the page's requests). */
export type Render = (url: URL, gate: () => Promise<boolean> | boolean, signal?: AbortSignal) => Promise<unknown>
/** A navigation in progress, as the in-between hooks and the navigating store see it. */
/**
 * A navigation in progress, as the `navigating` store and the swap hooks see it: where it comes from and goes, its
 * type (push, replace, reload, traverse), its phase, and a signal that aborts when a newer navigation takes over.
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#navigating
 */
export type Transition = { from: URL; to: URL; type: string; phase: 'guarding' | 'loading' | 'swapping'; signal: AbortSignal }
// Set by clarusjs/navigation, which islands bundle separately: told each step of a navigation (guarding, loading,
// swapping, swapped, then undefined when it ends), it runs the in-between hooks and updates the navigating store. The
// navigation waits for the promise it returns.
type Step = Transition['phase'] | 'swapped' | undefined
type Hub = (step: Step, t: Transition) => unknown
export type Pick = (url: URL) => Render | false | null | undefined

type NavigateEvent = {
  canIntercept: boolean
  hashChange: boolean
  downloadRequest: string | null
  formData: FormData | null
  destination: { url: string; sameDocument: boolean; key?: string }
  navigationType: string
  signal: AbortSignal
  intercept(options: { handler(): Promise<void>; precommitHandler?(): Promise<void>; scroll?: 'after-transition' | 'manual' }): void
  info?: unknown
  sourceElement?: Element | null
  scroll(): void
}

/** The number of the latest navigation taken over (0 before any): only that one may change the document. */
export let latest = 0
// A URL that failed to render loads normally, never taken over again (its reload is itself a navigation to it).
let fallback = ''
// The entry a failed Back or Forward returns to: the page still shown (#1054)
let restore = ''
// While navigations run, the entry whose page is shown: a Back still loading when another took over never showed its
// page (#1331 review). Cleared once one is let in (a failure after that stays on its page), or a task after the
// latest ends (a newer one has taken over by then; a failed one's way back reads it first)
let shown: string | undefined
let swapping = false
// The URL a held navigation is loading (not committed yet).
let held = ''
// #1946: the page each history entry shows, by its key: one the page's own pushState/replaceState made is the page's
// it was made on; one a swap made starts a page. Back or Forward between entries of the page shown is the page's.
const pages: Record<string, number> = {}
let page = 0 // the pages swapped in so far
let now = 0 // the page shown
const key = () => (globalThis as { navigation?: { currentEntry?: { key: string } } }).navigation?.currentEntry?.key!
// The page's own inline scroll-behavior while a navigation's commit has made scrolling instant (else undefined).
let ownScroll: string | null | undefined

/**
 * The navigator calls it right after it puts the new page in, before its islands load: the navigation's scroll (to the
 * top, its #hash, or the position Back and Forward restore) happens then. Left to the browser, it waits until the
 * navigation ends, after the islands' modules arrive: on a first visit the new page showed at the old page's position.
 */
export let swapped = () => {}

/**
 * Starts loading the new page's islands that attach right away (no `a` mode) as soon as its HTML is parsed, so their
 * chunks arrive alongside the stylesheets and the in-between hooks; never awaited (a slow chunk must not hold the old
 * page, #903). Resolved against the page, as the loader resolves them after the swap, so its own import finds them in
 * the module map. Failures are the loader's to report.
 * ponytail: from the page's origin only, within what the loader allows; a CDN base's islands (the loader's origin)
 * still load when they attach. Add `new URL(import.meta.url).origin` (~19 B) when the budget has room.
 */
export function preload(doc: ParentNode, url: URL, early?: 1): void {
  // and what a fragment lists they import (#906: the build's modulepreload links), so no level waits for the one above.
  // `early` only downloads them (a modulepreload link runs nothing, and the import finds the module in the module map):
  // fragment navigation runs them once the swap is still current and its page data handed over (#1857 review).
  // ponytail: the links stay in <head>, one set per navigation; harmless. A fetch() is ~40 B gzip less, but fills the
  // HTTP cache, not the module map: the import asks again.
  for (const el of doc.querySelectorAll('cl-island:not([a]),link[rel=modulepreload]')) {
    const { href } = new URL(el.getAttribute('src') ?? el.getAttribute('href')!, url)
    if (href.startsWith(url.origin + '/')) early ? document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href })) : import(/* @vite-ignore */ href).catch(() => {})
  }
}

/** The router put in the next page's <html> attributes: keep scrolling instant, then put back that page's own. */
export function newRoot({ style }: HTMLElement): void {
  if (ownScroll != null) (ownScroll = style.scrollBehavior), (style.scrollBehavior = 'auto')
}

/**
 * Take over the navigations `pick` wants. A page loads one navigator (the router or fragments), so one picker.
 * @stability stable
 * @see https://clarusjs.com/guide/client-routes
 * @see https://clarusjs.com/guide/fragment-navigation
 */
export function takeOver(pick: Pick): void {
  const nav = (globalThis as { navigation?: EventTarget }).navigation
  // not an entry a navigation taken over commits: its swap says its page (or, cancelled, it has none)
  const mark = () => held || swapping || (pages[key()] ??= now)
  mark()
  nav?.addEventListener('currententrychange', mark)
  nav?.addEventListener('navigate', (e) => onNavigate(e as never, pick))
}

export function onNavigate(e: NavigateEvent, pick: Pick): void {
  // A #hash, and the page's own history.pushState/replaceState (same-document push or replace), are never a page
  // load, except while a swap runs after its URL changed: they abort it, so this navigation shows the new page.
  // A reload is a reload (location.reload(), the dev server's after an edit): the page's scripts run again.
  if (!e.canIntercept || e.hashChange || e.downloadRequest != null || e.formData || e.navigationType == 'reload') return
  // The way back from a failed Back or Forward: its URL only, the page is already there
  if (restore && e.destination.key == restore) return (restore = ''), e.intercept({} as never)
  // Push and replace (same-document ones too): not a traverse (back/forward), and reloads are left above.
  const hold = e.navigationType != 'traverse'
  if (!hold && e.destination.sameDocument && pages[(e.destination as { key: string }).key] === now) return
  if (e.destination.sameDocument && hold && !swapping) {
    // The page's own history change aborts a navigation whose URL is held: it goes on to its page right after.
    if (held) setTimeout((navigation as { navigate(url: string): unknown }).navigate.bind(navigation, held)) // it fired this event
    return
  }
  const url = new URL(e.destination.url)
  // A link marked data-cl-reload or rel="external" loads as the browser loads it (#904·5; files: fragments.ts).
  // ponytail: another app on this origin is still asked for its fragment (refused by its build id, then loaded); a
  // base check would skip the request.
  if (e.sourceElement?.closest('[data-cl-reload],[rel~=external]')) return
  const render = url.href != fallback && pick(url)
  if (!render) return
  const id = ++latest
  shown ||= (globalThis as { navigation?: { currentEntry?: { key: string } } }).navigation?.currentEntry?.key
  // scroll: false (navigate()'s option): where the visitor is, put back after the swap (replacing the content can
  // briefly shorten the page, and the browser then clamps the position).
  const keep = (e.info as { scroll?: boolean } | undefined)?.scroll === false && [scrollX, scrollY] as const
  const isCurrent = () => latest == id && !e.signal.aborted
  // Its phase is set by the first step, below.
  const t = { from: new URL(location.href), to: url, type: e.navigationType, signal: e.signal } as Transition
  const { dataset: data, style } = document.documentElement
  // Each step: on <html data-cl-navigating> (for CSS), then to clarusjs/navigation when an island loaded it.
  const step = async (s?: Step) => {
    if (s != 'swapped') s ? (data.clNavigating = t.phase = s) : delete data.clNavigating
    await (globalThis as { __clNav?: Hub }).__clNav?.(s, t)
  }
  // Push and replace hold the URL while the page loads, where the browser can (precommitHandler; others ignore it and
  // only run handler): it changes once the page is ready to swap in, so an abort before that leaves page and URL as
  // they were. Back/forward and reloads change it at once. Until its URL changes, a held navigation leaves the page's
  // own history changes alone (see above).
  swapping = !hold
  held = hold ? url.href : ''
  let ready!: () => void
  let commit!: () => void
  const atGate = new Promise<void>((r) => (ready = r))
  // From the commit on, this navigation's scroll (to the top, a #hash or the restored position) is a jump, as on a full
  // page load, even under scroll-behavior: smooth; in-page #hash links (never taken over) keep it (#905). The page's own
  // (its inline value, if any) comes back 300 ms after the latest navigation ends: Back and Forward restore
  // their position some ms after it (Chromium: ~25 ms), after a scroll to the top when the swap shortens the page, so
  // neither scrollend nor a task later will do.
  // ponytail: a fixed delay; a restore later than 300 ms (a very slow device) animates again.
  const onCommit = new Promise<void>((r) => (commit = () => {
    swapping = true
    held = ''
    ownScroll ??= style.scrollBehavior
    style.scrollBehavior = 'auto'
    r()
  }))
  let running: Promise<void> | undefined
  // Ends this attempt (unless a newer one started): also when it is cancelled before its handlers ever run. `held`
  // clears a task later: a page's own history change aborts this attempt just before its event reaches us, and still
  // has to find it (see above). The page's scroll-behavior comes back if a commit set it (this one's, or an older one's
  // when this one was cancelled before its own).
  const end = () => {
    if (latest == id) {
      swapping = false
      step()
      setTimeout(() => latest == id && (held = shown = ''))
      setTimeout(() => latest == id && ownScroll != null && ((style.scrollBehavior = ownScroll), (ownScroll = null)), 300)
    }
  }
  e.signal.onabort = end
  // Guarding first: beforeNavigate hooks may still cancel or redirect (#1544). From the handlers, once every navigate
  // listener (each hook) has run; stopped or superseded meanwhile, nothing is fetched.
  const work = () => (running = step('guarding').then(() => isCurrent() && (step('loading'), render(url, async () => {
    if (!isCurrent()) return false
    ready()
    await onCommit
    await step('swapping')
    if (!isCurrent()) return false // superseded meanwhile: the entry is the newer navigation's to say
    // the page this entry shows from now on: a new one, unless Back or Forward came to an entry that had one
    const k = key()
    now = pages[k] = hold ? ++page : pages[k] ?? ++page
    // Once: the browser doesn't scroll again when the navigation ends. scroll: false keeps the position (restored below).
    // Its page let in: a failure after that (an afterSwap hook) leaves that page, under its own URL (no way back)
    return isCurrent() && !!(shown = '', swapped = () => (swapped = () => {}, keep || e.scroll()))
  }, e.signal))).then((): unknown => isCurrent() && (keep && scrollTo(...keep), step('swapped'))).catch((err: unknown) => {
    if (!isCurrent()) return
    // Loaded normally: a reload once the URL changed (assign() would only move within the page with a #hash), else
    // the new URL. After the failure is reported, so starting that load doesn't turn it into a cancellation.
    // Offline, that load would only show the browser's error page: stay (a held URL never changed), and try again
    // on the next click (#904). A render throws a number under 500 for a page with nothing to swap in (no fragment, a
    // redirect, another build): it loads normally, offline too (it was answered), and that's no failure (#904): not reported, so the
    // URL is let in, and the reload starts once the navigation has ended.
    if ((err as number) < 500 || navigator.onLine) (fallback = url.href), setTimeout(() => (location.href == url.href ? location.reload() : location.assign(url.href)))
    // offline, a Back or Forward already changed the URL: back to the page shown (#1054), unless a navigation started
    // since (onNavigateError's)
    else if (!hold && shown) setTimeout(() => latest == id && (navigation as { traverseTo(key: string): unknown }).traverseTo(restore = shown!))
    if (!((err as number) < 500)) throw err // reported as navigateerror (onNavigateError)
  }).finally(end) as Promise<void>)
  e.intercept({
    // Scroll: the browser's (Back/Forward restore the position, a new page starts at the top, a #hash scrolls to it),
    // unless navigate(…, { scroll: false }) asked to stay where the visitor is.
    scroll: keep ? 'manual' : undefined, // undefined: the browser's own ('after-transition')
    // Resolves when the page is ready to swap in; rejects with a failure before that (reported, URL unchanged).
    precommitHandler: hold ? () => Promise.race([atGate, work()]) : undefined,
    handler: () => (commit(), running ?? work()),
  })
}

// The devtools in the page (#1651, #1653): a toggle button, the panel (a same-origin iframe at /__clarusjs/devtools/),
// and the element picker's outline and label. Plain DOM in a shadow root: the page's CSS doesn't reach in, and nothing
// here goes through the app's runtime. The panel reaches the page through window.__clarusjsDevtools (bridge.ts).
import { EVENTS, type Bridge } from './bridge.ts'
import { readHead } from './head-report.ts'
import { flatten, show } from './inspect.ts'
import { call } from './rpc.ts'
import { readScale, SCALE, SCALES, type Scale } from './settings.ts'
import { buildTree, type TreeNode } from './tree.ts'

const POSITION = 'clarusjs-devtools:position'
// #1722: the window's place and size, and its text size (S by default)
const WINDOW = 'clarusjs-devtools:window'
const CSS = `
:host { all: initial; font: 14px/1.4 system-ui, sans-serif; color: #1c1c1e; --accent: #0b6e70; }
* { box-sizing: border-box; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
/* The window follows the OS theme (Canvas): on a dark one the accent is lighter, so its text keeps its contrast */
@media (prefers-color-scheme: dark) { aside { --accent: #5ec4c6; } }
.toggle { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 40px; height: 40px; border-radius: 50%;
  border: 1px solid #c7c7cc; background: #fff; color: inherit; display: grid; place-items: center; padding: 0; cursor: pointer; --logo-knock: #fff;
  touch-action: none; box-shadow: 0 2px 8px #0003; }
/* #1722: a floating window, moved by its title bar and stretched from any edge or corner (both kept), over the page. */
aside { position: fixed; z-index: 2147483646; display: flex; flex-direction: column; overflow: hidden;
  font-size: var(--scale, 14px); width: 760px; height: 560px; min-width: min(320px, 100vw); min-height: min(240px, 100vh); max-width: 100vw; max-height: 100vh;
  background: Canvas; color: CanvasText; color-scheme: light dark; border: 1px solid #8886; border-radius: 10px; box-shadow: 0 12px 40px #0004; }
aside[hidden], [hidden] { display: none; }
/* In em: it follows the size setting, as the panel does. */
.bar { display: flex; align-items: center; gap: 0.5em; min-height: 2.25em; padding: 0.15em 0.35em 0.15em 0.75em; cursor: move; user-select: none; touch-action: none;
  border-bottom: 1px solid #8884; font: 600 0.8125em system-ui, sans-serif; }
.bar .title { flex: 1; }
.bar fieldset { display: flex; margin: 0; padding: 1px; gap: 1px; border: 1px solid #8884; border-radius: 0.4em; }
.bar label { position: relative; display: grid; cursor: pointer; }
/* The radio covers its letter: a click anywhere on it is the radio's */
.bar input { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.bar label span { display: inline-grid; place-items: center; min-width: max(24px, 2em); min-height: max(22px, 1.8em); border-radius: 0.3em; font-weight: 500; color: color-mix(in srgb, CanvasText 70%, transparent); }
.bar input:checked + span { background: color-mix(in srgb, var(--accent) 16%, transparent); color: var(--accent); font-weight: 600; }
.bar input:focus-visible + span { outline: 2px solid var(--accent); outline-offset: 1px; }
.bar button { display: grid; place-items: center; min-width: max(24px, 2em); min-height: max(24px, 2em); border: 0; background: none; color: inherit; cursor: pointer; font: 1.25em/1 system-ui; padding: 0; border-radius: 50%; opacity: 0.7; }
.bar button:hover { opacity: 1; }
.bar button:hover, .bar label:hover input:not(:checked) + span { background: #8883; }
iframe { border: 0; width: 100%; flex: 1; display: block; }
/* #1986: until the panel's page has loaded (its first open compiles it), the window says so */
.loading { flex: 1; display: flex; align-items: center; justify-content: center; gap: 0.6em; margin: 0; font-size: 0.875em; opacity: 0.75; }
.loading::before { content: ''; width: 1em; height: 1em; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; }
@media (prefers-reduced-motion: no-preference) { .loading::before { animation: spin 0.8s linear infinite; } }
@keyframes spin { to { transform: rotate(1turn); } }
/* While dragged or resized, the panel's iframe doesn't take the pointer. */
aside.moving iframe { pointer-events: none; }
/* Its edges and corners: thin strips over the edge, each with its resize cursor */
.edge { position: absolute; z-index: 1; touch-action: none; }
.edge[data-edge='n'], .edge[data-edge='s'] { left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.edge[data-edge='e'], .edge[data-edge='w'] { top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
.edge[data-edge='n'] { top: 0; } .edge[data-edge='s'] { bottom: 0; } .edge[data-edge='e'] { right: 0; } .edge[data-edge='w'] { left: 0; }
.edge[data-edge$='e'][data-edge^='n'], .edge[data-edge$='e'][data-edge^='s'], .edge[data-edge$='w'][data-edge^='n'], .edge[data-edge$='w'][data-edge^='s'] { width: 12px; height: 12px; }
.edge[data-edge='nw'] { top: 0; left: 0; cursor: nwse-resize; } .edge[data-edge='se'] { bottom: 0; right: 0; cursor: nwse-resize; }
.edge[data-edge='ne'] { top: 0; right: 0; cursor: nesw-resize; } .edge[data-edge='sw'] { bottom: 0; left: 0; cursor: nesw-resize; }
.outline { position: fixed; z-index: 2147483645; pointer-events: none; border: 2px solid var(--accent); background: #0b6e701a; border-radius: 2px; }
.label { position: fixed; z-index: 2147483647; pointer-events: none; background: #1c1c1e; color: #fff; padding: 2px 6px; border-radius: 4px; font: 12px ui-monospace, monospace; }
@media (prefers-reduced-motion: no-preference) { .outline { transition: all 80ms ease-out; } }
`
const UNKNOWN = "a component the dev server doesn't know"

const box = (els: Element[]) => {
  const rects = els.filter((e) => e.isConnected).map((e) => e.getBoundingClientRect()).filter((r) => r.width || r.height)
  if (!rects.length) return undefined
  const left = Math.min(...rects.map((r) => r.left)), top = Math.min(...rects.map((r) => r.top))
  return { left, top, width: Math.max(...rects.map((r) => r.right)) - left, height: Math.max(...rects.map((r) => r.bottom)) - top }
}
const send = (type: string, detail?: unknown) => dispatchEvent(new CustomEvent(type, { detail }))
// The component an element belongs to, as the picker names it: the nearest island or cl-c- scope; an island's own
// root belongs to the island.
const ownerOf = (el: Element): Element | null => {
  const owner = el.closest('cl-island, [class*="cl-c-"]')
  return owner && owner.localName !== 'cl-island' && owner.parentElement?.localName === 'cl-island' ? owner.parentElement : owner
}

/** Adds the devtools to the page, once. With `hub` (the Vite DevTools dock shows the panel), no button or drawer. */
export function mount({ hub = false }: { hub?: boolean } = {}): void {
  if (document.querySelector('clarusjs-devtools')) return
  const host = document.createElement('clarusjs-devtools')
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${CSS}</style>
<button class="toggle" type="button" aria-label="clarusjs devtools" aria-expanded="false" title="clarusjs devtools (Alt+Shift+D)"><svg viewBox="0 0 128 128" width="26" height="26" aria-hidden="true"><path d="M 25 30 H 103 L 114 44 L 64 116 L 14 44 Z" fill="var(--logo-glass, rgba(11, 110, 112, 0.12))" stroke="var(--logo-deep, #0b6e70)" stroke-width="4.5" stroke-linejoin="round"/><path d="M 26 30 H 102" stroke="var(--logo-deep, #0b6e70)" stroke-width="9" stroke-linecap="round"/><path d="M 64 30 V 108" stroke="var(--logo-deep, #0b6e70)" stroke-width="9" stroke-linecap="round" stroke-opacity="0.4"/><path d="M 74 6 H 93 L 66 48 H 84 L 46 76 L 60 56 H 44 Z" fill="var(--logo-bolt, #f2b705)" stroke="var(--logo-deep, #0b6e70)" stroke-width="2.5" stroke-linejoin="round"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M 68.5 79 A 5.5 5.5 0 1 0 68.5 87 M 60.5 92 V 102.5 H 67.5" stroke="var(--logo-knock, #fbfcfc)" stroke-width="7"/><path d="M 68.5 79 A 5.5 5.5 0 1 0 68.5 87 M 60.5 92 V 102.5 H 67.5" stroke="var(--logo-deep, #0b6e70)" stroke-width="3"/></g></svg></button>
<aside aria-label="clarusjs devtools" hidden><div class="bar" data-testid="title-bar"><span class="title">clarusjs devtools</span><fieldset><legend hidden>Text size</legend>${Object.entries(SCALES).map(([k, [name]]) => `<label title="${name} text"><input type="radio" name="scale" value="${k}" aria-label="${name}"><span aria-hidden="true">${k.toUpperCase()}</span></label>`).join('')}</fieldset><button type="button" class="close" aria-label="Close the devtools" title="Close (Alt+Shift+D)">×</button></div>${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((e) => `<div class="edge" data-edge="${e}" aria-hidden="true"></div>`).join('')}</aside>
<div class="outline" hidden></div><div class="label" hidden></div>`
  // On <html>, after the body: a navigation that puts a new body in (a fragment swap without data-cl-swap, a client
  // route) leaves it in place (#2057)
  document.documentElement.append(host)
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!
  const toggle = $<HTMLButtonElement>('.toggle'), drawer = $<HTMLElement>('aside'), outline = $<HTMLElement>('.outline'), label = $<HTMLElement>('.label')
  // The hub's dock opens the panel and owns Shift+Alt+D: the picker, its outline and the bridge stay.
  if (hub) toggle.remove(), drawer.remove()

  // What's outlined now, kept in place while the page scrolls.
  let lit: { els: Element[]; text?: string } | null = null
  const highlight = (els: Element[] | null, text?: string) => {
    lit = els && { els, text }
    const b = els && box(els)
    outline.hidden = !b
    if (b) Object.assign(outline.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` })
    label.hidden = !b || text === undefined
    if (b && text !== undefined) {
      label.textContent = text
      Object.assign(label.style, { left: `${b.left}px`, top: `${Math.max(0, b.top - 22)}px` })
    }
  }
  addEventListener('scroll', () => lit && highlight(lit.els, lit.text), true)
  addEventListener('resize', () => lit && highlight(lit.els, lit.text))

  // Under Vite's base, where its middleware answers (#2059)
  const openInEditor = (file: string) => void fetch(`${import.meta.env.BASE_URL}__open-in-editor?file=${encodeURIComponent(file)}`)

  // The picker: hover names the nearest component, a click hands the element to the panel, Alt-click opens its file,
  // Escape leaves. Its clicks never reach the page.
  let picking = false
  let scopes: Record<string, string> | undefined
  // Whether scopes came from the server: a failed ask (the dev server restarting) is asked again by the next page() (#2058)
  let named = false
  const askScopes = () => call<Record<string, string>>('components').then((s) => { scopes = s; named = true }, () => { scopes ??= {} })
  // Whether the picker was asked to be on: it turns on once it knows the components (to name what is hovered), unless
  // it was turned off meanwhile.
  let wanted = false
  const setPicking = (on: boolean) => {
    wanted = on
    if (on && !scopes) {
      return void askScopes().then(() => { if (wanted) setPicking(true) })
    }
    picking = on
    label.hidden = true
    if (!on) highlight(null)
    else if (under?.isConnected) name(under)
    send(EVENTS.pick, { on })
  }
  const fileOf = (owner: Element) => {
    if (owner.localName === 'cl-island') return decodeURI(new URL(owner.getAttribute('src') ?? '', location.href).pathname).replace(/^\//, '')
    const scope = /(?:^|\s)cl-c-(\S+)/.exec(owner.getAttribute('class') ?? '')?.[1]
    return (scope && scopes?.[scope]) || UNKNOWN
  }
  const target = (e: Event) => {
    const el = e.composedPath()[0]
    return el instanceof Element && el !== host && !host.contains(el) ? el : undefined
  }
  // The element under the pointer, kept while the picker is off too: turned on, it names that one at once.
  let under: Element | undefined
  const name = (el: Element | undefined) => {
    const owner = el && ownerOf(el)
    highlight(owner ? (owner.localName === 'cl-island' ? [owner, ...owner.children] : [owner]) : null, owner ? fileOf(owner) : undefined)
  }
  addEventListener('pointermove', (e) => {
    under = target(e)
    if (picking) name(under)
  }, true)
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup'] as const) {
    addEventListener(type, (e) => { if (picking && target(e)) e.stopPropagation(), e.preventDefault() }, true)
  }
  addEventListener('click', (e) => {
    if (!picking) return
    const el = target(e)
    if (!el) return
    e.preventDefault()
    e.stopPropagation()
    if (e.altKey) {
      const owner = ownerOf(el)
      const file = owner && fileOf(owner)
      return void (file && file !== UNKNOWN && openInEditor(file))
    }
    setPicking(false)
    chosen = el
    send(EVENTS.picked)
  }, true)

  // The page's side of the panel's questions (bridge.ts): the tree read here, from the page's own document, and handed
  // over as plain data; the panel names a node by its id in the last answer.
  let nodes: TreeNode[] = []
  let nearest: (el: Element) => TreeNode | undefined = () => undefined
  // The selected element: a pick, or a row chosen in the panel. Kept across rebuilds (the node is found again from it).
  let chosen: Element | undefined
  const outlineOf = (n: TreeNode | undefined) => highlight(n ? n.elements : null)
  const bridge: Bridge = {
    call,
    async page() {
      if (!named) await askScopes()
      const tree = buildTree(document.body, scopes!, (el) => el === host)
      const flat = flatten(tree.roots)
      nodes = flat.map((r) => r.node)
      nearest = tree.nearest
      const now = chosen && nearest(chosen)
      return {
        nodes: flat.map(({ node: { kind, name, file, island }, depth }, id) => ({
          id, depth, kind, name, file,
          island: island && { attach: island.attach, status: island.status, props: show(island.props) ?? '—', state: show(island.state) ?? '—', live: show(island.live) ?? '—' },
        })),
        chosen: now ? nodes.indexOf(now) : -1,
        path: location.pathname,
      }
    },
    choose(id) {
      chosen = nodes[id]?.elements[0]
      outlineOf(nodes[id])
    },
    highlight(id) {
      if (picking) return
      outlineOf(id < 0 ? chosen && nearest(chosen) : nodes[id])
    },
    pick: setPicking,
    openInEditor,
    head: async () => { try { return readHead(document, location.href) } catch { return null } },
    navigate(path) {
      // Only a path on this site, as the browser reads it: a tab or line break in it is dropped, so /\t/host is //host (#1997)
      let to: URL | undefined
      try { to = new URL(path, location.href) } catch {}
      if (path.startsWith('/') && to?.origin === location.origin) location.assign(to.href)
    },
    on(event, listener) {
      const heard = (e: Event) => listener((e as CustomEvent).detail)
      addEventListener(event, heard)
      return () => removeEventListener(event, heard)
    },
    base: import.meta.env.BASE_URL,
  }
  ;(globalThis as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools = bridge

  // The button: where it was left, draggable; a click opens the panel.
  const place = (x: number, y: number) => {
    x = Math.max(0, Math.min(innerWidth - 40, x)); y = Math.max(0, Math.min(innerHeight - 40, y))
    Object.assign(toggle.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' })
  }
  try {
    const saved = JSON.parse(localStorage.getItem(POSITION) ?? 'null') as { x: number; y: number } | null
    if (saved) place(saved.x, saved.y)
  } catch {}
  let drag: { dx: number; dy: number; moved: boolean } | undefined, dragged = false
  toggle.addEventListener('pointerdown', (e) => {
    const r = toggle.getBoundingClientRect()
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }
    toggle.setPointerCapture(e.pointerId)
  })
  toggle.addEventListener('pointermove', (e) => {
    if (!drag) return
    const r = toggle.getBoundingClientRect()
    if (!drag.moved && Math.hypot(e.clientX - drag.dx - r.left, e.clientY - drag.dy - r.top) < 4) return
    drag.moved = true
    place(e.clientX - drag.dx, e.clientY - drag.dy)
  })
  toggle.addEventListener('pointerup', () => {
    if (drag?.moved) {
      dragged = true
      const r = toggle.getBoundingClientRect()
      try { localStorage.setItem(POSITION, JSON.stringify({ x: r.left, y: r.top })) } catch {}
    }
    drag = undefined
  })
  toggle.addEventListener('click', () => {
    if (dragged) return void (dragged = false)
    setOpen(drawer.hidden !== false)
  })

  const setOpen = (open: boolean) => {
    // The panel loads the first time it opens.
    if (open && !drawer.querySelector('iframe')) {
      const frame = Object.assign(document.createElement('iframe'), { src: '/__clarusjs/devtools/', title: 'clarusjs devtools panel' })
      // #1986: the window says it's loading until the panel's page has (then the frame takes its place)
      const loading = Object.assign(document.createElement('p'), { className: 'loading', textContent: 'Loading the devtools…' })
      loading.setAttribute('role', 'status')
      frame.hidden = true
      frame.addEventListener('load', () => { loading.remove(); frame.hidden = false }, { once: true })
      // each load of the panel's page: its size, and one bar (#1722 review): the window's title bar names the tab
      // shown, from the panel's own header, which is then for screen readers only
      frame.addEventListener('load', () => {
        applyScale(readScale())
        const doc = frame.contentDocument
        const heading = doc?.querySelector<HTMLElement>('.dt-title')
        if (!doc || !heading) return
        doc.documentElement.toggleAttribute('data-in-window', true)
        const name = () => { title.textContent = `clarusjs · ${heading.innerText.trim()}` }
        new MutationObserver(name).observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] })
        name()
      })
      drawer.append(loading, frame)
    }
    drawer.hidden = !open
    if (open) placeWindow()
    toggle.setAttribute('aria-expanded', String(open))
    if (!open) setPicking(false)
  }
  // #1722: the window. Where it was left, else above the button at the bottom right; kept inside the page.
  const readWindow = (): { x: number; y: number; w: number; h: number } | null => {
    try { return JSON.parse(localStorage.getItem(WINDOW) ?? 'null') } catch { return null }
  }
  const placeWindow = (x?: number, y?: number) => {
    const saved = readWindow()
    if (saved && x === undefined) Object.assign(drawer.style, { width: `${saved.w}px`, height: `${saved.h}px` })
    const w = drawer.offsetWidth, h = drawer.offsetHeight
    x ??= saved?.x ?? innerWidth - w - 16
    y ??= saved?.y ?? innerHeight - h - 72
    Object.assign(drawer.style, { left: `${Math.max(0, Math.min(innerWidth - w, x))}px`, top: `${Math.max(0, Math.min(innerHeight - h, y))}px` })
  }
  const saveWindow = () => {
    const r = drawer.getBoundingClientRect()
    try { if (r.width) localStorage.setItem(WINDOW, JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height })) } catch {} // storage denied: kept for this page only
  }
  const bar = drawer.querySelector<HTMLElement>('.bar')! // from the drawer: with the hub it's out of the page, and nothing here runs
  const title = bar.querySelector<HTMLElement>('.title')!
  let move: { dx: number; dy: number } | undefined
  bar.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('button, label')) return
    const r = drawer.getBoundingClientRect()
    move = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    bar.setPointerCapture(e.pointerId)
    drawer.classList.add('moving')
  })
  bar.addEventListener('pointermove', (e) => move && placeWindow(e.clientX - move.dx, e.clientY - move.dy))
  // Let go, or cancelled (a touch screen turning): the panel takes the pointer again either way
  const drop = () => {
    if (!move) return
    move = undefined
    drawer.classList.remove('moving')
    saveWindow()
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(type, drop)
  // Stretched from an edge or corner: the opposite side stays; no smaller than its minimum, kept inside the page.
  // ponytail: pointer only; the size setting (S, M, L) and the remembered box are the keyboard's way to a bigger panel
  const MIN_W = 320, MIN_H = 240
  // One pointer owns a stretch: another touch meanwhile is ignored, and so are its moves and release (#1864 review)
  let stretch: { id: number; edge: string; x: number; y: number; r: DOMRect } | undefined
  for (const handle of drawer.querySelectorAll<HTMLElement>('.edge')) {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      if (stretch) return
      stretch = { id: e.pointerId, edge: handle.dataset.edge!, x: e.clientX, y: e.clientY, r: drawer.getBoundingClientRect() }
      try { handle.setPointerCapture(e.pointerId) } catch {} // a pointer already gone: the moves still come while it's over the edge
      drawer.classList.add('moving')
    })
    handle.addEventListener('pointermove', (e) => {
      if (stretch?.id !== e.pointerId) return
      const { edge, r } = stretch
      let { left, top, right, bottom } = r
      const minW = Math.min(MIN_W, innerWidth), minH = Math.min(MIN_H, innerHeight)
      if (edge.includes('w')) left = Math.max(0, Math.min(right - minW, r.left + e.clientX - stretch.x))
      if (edge.includes('e')) right = Math.min(innerWidth, Math.max(left + minW, r.right + e.clientX - stretch.x))
      if (edge.includes('n')) top = Math.max(0, Math.min(bottom - minH, r.top + e.clientY - stretch.y))
      if (edge.includes('s')) bottom = Math.min(innerHeight, Math.max(top + minH, r.bottom + e.clientY - stretch.y))
      Object.assign(drawer.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` })
    })
    const let_go = (e: Event) => {
      if (stretch?.id !== (e as PointerEvent).pointerId) return
      stretch = undefined
      drawer.classList.remove('moving')
      saveWindow()
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, let_go)
  }
  // Resized (an edge, or the page's own code): kept (only a size it was given, not the first layout)
  let sized = false
  // and kept inside the page: a corner dragged past its edge moves the window back (#1722 review)
  new ResizeObserver(() => { if (!drawer.hidden && sized) { placeWindow(drawer.offsetLeft, drawer.offsetTop); saveWindow() } sized = !drawer.hidden }).observe(drawer)
  addEventListener('resize', () => { if (!drawer.hidden) placeWindow(drawer.offsetLeft, drawer.offsetTop) })
  drawer.querySelector<HTMLButtonElement>('.close')!.addEventListener('click', () => { setOpen(false); toggle.focus() })
  // The text size: the panel's root font size (its CSS is in rem), set on each of its pages as it loads
  const applyScale = (scale: Scale) => {
    for (const input of drawer.querySelectorAll<HTMLInputElement>('input[name="scale"]')) input.checked = input.value === scale
    drawer.style.setProperty('--scale', SCALES[scale][1])
    const doc = drawer.querySelector('iframe')?.contentDocument
    if (doc) doc.documentElement.style.fontSize = SCALES[scale][1]
  }
  for (const input of drawer.querySelectorAll<HTMLInputElement>('input[name="scale"]'))
    input.addEventListener('change', () => { try { localStorage.setItem(SCALE, input.value) } catch {} applyScale(input.value as Scale) })
  applyScale(readScale())
  // The Settings tab (in the panel, same origin) set it: the window follows
  addEventListener('storage', (e) => { if (e.key === SCALE) applyScale(readScale()) })

  addEventListener('keydown', (e) => {
    if (!hub && e.altKey && e.shiftKey && e.code === 'KeyD') return e.preventDefault(), setOpen(drawer.hidden !== false)
    if (e.key === 'Escape' && picking) setPicking(false)
  })

  // Tell the panel when the page changes (a navigation or fragment swap, HMR, an island attaching or updating), when
  // the routes change, and when a saved file was applied.
  let queued = false
  const changes = new MutationObserver(() => {
    // With the hub, the page can't see whether the dock's panel is open: always tell it.
    if (queued || (!hub && drawer.hidden)) return
    queued = true
    requestAnimationFrame(() => { queued = false; send(EVENTS.changed) })
  })
  // The whole document: the head too (a title or meta change alone is a change for the Head tab, review), and the body
  // a navigation puts in, not the one it took out (#2057)
  changes.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
  import.meta.hot?.on('clarusjs:routes', () => send(EVENTS.routes))
  import.meta.hot?.on('vite:afterUpdate', () => send(EVENTS.updated))
  import.meta.hot?.on('clarusjs:trace', (record) => send(EVENTS.trace, record))
}

// The devtools in the page (#1651, #1653): a toggle button, the panel (a same-origin iframe at /__clarusjs/devtools/),
// and the element picker's outline and label. Plain DOM in a shadow root: the page's CSS doesn't reach in, and nothing
// here goes through the app's runtime. The panel reaches the page through window.__clarusjsDevtools (bridge.ts).
import { EVENTS, type Bridge } from './bridge.ts'
import { call } from './rpc.ts'

const POSITION = 'clarusjs-devtools:position'
const CSS = `
:host { all: initial; font: 13px/1.4 system-ui, sans-serif; color: #1c1c1e; }
* { box-sizing: border-box; }
:focus-visible { outline: 2px solid #2f6fed; outline-offset: 2px; }
.toggle { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 40px; height: 40px; border-radius: 50%;
  border: 1px solid #c7c7cc; background: #fff; color: inherit; display: grid; place-items: center; padding: 0; cursor: pointer; --logo-knock: #fff;
  touch-action: none; box-shadow: 0 2px 8px #0003; }
/* While the panel is open, the button sits beside it, not over it (a dragged button stays where it was put). */
.toggle.beside { right: min(calc(min(440px, 100vw) + 16px), calc(100vw - 56px)); }
aside { position: fixed; top: 0; right: 0; bottom: 0; z-index: 2147483646; width: min(440px, 100vw); background: Canvas;
  color-scheme: light dark; border-left: 1px solid #8884; box-shadow: -8px 0 24px #0003; }
aside[hidden], [hidden] { display: none; }
iframe { border: 0; width: 100%; height: 100%; display: block; }
.outline { position: fixed; z-index: 2147483645; pointer-events: none; border: 2px solid #2f6fed; background: #2f6fed1a; border-radius: 2px; }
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
<aside aria-label="clarusjs devtools" hidden></aside>
<div class="outline" hidden></div><div class="label" hidden></div>`
  document.body.append(host)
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

  const openInEditor = (file: string) => void fetch(`/__open-in-editor?file=${encodeURIComponent(file)}`)

  // The picker: hover names the nearest component, a click hands the element to the panel, Alt-click opens its file,
  // Escape leaves. Its clicks never reach the page.
  let picking = false
  let scopes: Record<string, string> | undefined
  // Whether the picker was asked to be on: it turns on once it knows the components (to name what is hovered), unless
  // it was turned off meanwhile.
  let wanted = false
  const setPicking = (on: boolean) => {
    wanted = on
    if (on && !scopes) {
      const go = (s: Record<string, string>) => { scopes ??= s; if (wanted) setPicking(true) }
      return void call<Record<string, string>>('components').then(go, () => go({}))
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
    bridge.picked = el
    send(EVENTS.picked, { element: el })
  }, true)

  const bridge: Bridge = { call, highlight, pick: setPicking, picked: null, openInEditor, host, base: import.meta.env.BASE_URL }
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
      localStorage.setItem(POSITION, JSON.stringify({ x: r.left, y: r.top }))
    }
    drag = undefined
  })
  toggle.addEventListener('click', () => {
    if (dragged) return void (dragged = false)
    setOpen(drawer.hidden !== false)
  })

  const setOpen = (open: boolean) => {
    // The panel loads the first time it opens.
    if (open && !drawer.firstChild) drawer.append(Object.assign(document.createElement('iframe'), { src: '/__clarusjs/devtools/', title: 'clarusjs devtools panel' }))
    drawer.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    toggle.classList.toggle('beside', open)
    if (!open) setPicking(false)
  }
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
  // The head too: a title or meta change alone is a change for the Head tab (review).
  for (const node of [document.head, document.body]) changes.observe(node, { subtree: true, childList: true, attributes: true, characterData: true })
  import.meta.hot?.on('clarusjs:routes', () => send(EVENTS.routes))
  import.meta.hot?.on('vite:afterUpdate', () => send(EVENTS.updated))
  import.meta.hot?.on('clarusjs:trace', (record) => send(EVENTS.trace, record))
}

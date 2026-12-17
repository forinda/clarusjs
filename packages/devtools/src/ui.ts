// The toggle button, the drawer with the component tree and the element picker (#1651, #1652). Plain DOM in a shadow
// root: the page's CSS doesn't reach in, and nothing here goes through the app's runtime. Phase 3 (#1653) moves the
// tree and the details into the panel.
import { call } from './rpc.ts'
import { buildTree, type TreeNode } from './tree.ts'

const POSITION = 'clarusjs-devtools:position'
const CSS = `
:host { all: initial; font: 13px/1.4 system-ui, sans-serif; color: #1c1c1e; }
* { box-sizing: border-box; }
button { font: inherit; color: inherit; cursor: pointer; }
:focus-visible { outline: 2px solid #2f6fed; outline-offset: 2px; }
.toggle { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 40px; height: 40px; border-radius: 50%;
  border: 1px solid #c7c7cc; background: #fff; font-weight: 700; touch-action: none; box-shadow: 0 2px 8px #0003; }
aside { position: fixed; top: 0; right: 0; bottom: 0; z-index: 2147483646; width: min(380px, 100vw); overflow: auto;
  background: #fff; border-left: 1px solid #c7c7cc; padding: 12px; box-shadow: -4px 0 16px #0002; }
aside[hidden], [hidden] { display: none; }
header { display: flex; gap: 8px; align-items: center; justify-content: space-between; margin-bottom: 8px; }
header button, .details button { border: 1px solid #c7c7cc; background: #f2f2f7; border-radius: 6px; padding: 2px 10px; }
[aria-pressed="true"] { background: #2f6fed !important; color: #fff; }
ul { list-style: none; margin: 0; padding: 0 0 0 14px; }
.tree { padding: 0; margin-bottom: 12px; }
.tree button { display: flex; gap: 6px; width: 100%; text-align: left; border: 0; background: none; padding: 2px 4px; border-radius: 4px; }
.tree button:hover, .tree button[aria-current="true"] { background: #e5edfd; }
.badge { color: #5c5c63; font-size: 12px; }
.details h2 { font-size: 13px; margin: 0 0 4px; word-break: break-all; }
dl { margin: 8px 0 0; } dt { font-weight: 600; margin-top: 6px; } dd { margin: 0; }
pre { margin: 2px 0 0; white-space: pre-wrap; word-break: break-all; font: 12px ui-monospace, monospace; background: #f2f2f7; padding: 4px 6px; border-radius: 4px; }
.outline { position: fixed; z-index: 2147483645; pointer-events: none; border: 2px solid #2f6fed; background: #2f6fed1a; border-radius: 2px; }
.label { position: fixed; z-index: 2147483647; pointer-events: none; background: #1c1c1e; color: #fff; padding: 2px 6px; border-radius: 4px; font: 12px ui-monospace, monospace; }
@media (prefers-reduced-motion: no-preference) { .outline { transition: all 80ms ease-out; } }
`

const nameOf = (n: TreeNode) => n.file?.split('/').pop() ?? 'unknown component'
const badgeOf = (n: TreeNode) => (n.island ? `island · ${n.island.attach} · ${n.island.status}` : 'static')
// Island data as text: what JSON can't show (Map, Set, BigInt, undefined) in a readable form.
const show = (value: unknown) => value === undefined ? '—' : typeof value === 'string' ? value
  : JSON.stringify(value, (_, v: unknown) => typeof v === 'bigint' ? `${v}n` : v instanceof Map ? Object.fromEntries(v) : v instanceof Set ? [...v] : v === undefined ? null : v)
const box = (els: Element[]) => {
  const rects = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width || r.height)
  if (!rects.length) return undefined
  const left = Math.min(...rects.map((r) => r.left)), top = Math.min(...rects.map((r) => r.top))
  return { left, top, width: Math.max(...rects.map((r) => r.right)) - left, height: Math.max(...rects.map((r) => r.bottom)) - top }
}
const openInEditor = (file: string) => void fetch(`/__open-in-editor?file=${encodeURIComponent(file)}`)

/** Adds the devtools to the page, once. */
export function mount(): void {
  if (document.querySelector('clarusjs-devtools')) return
  const host = document.createElement('clarusjs-devtools')
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${CSS}</style>
<button class="toggle" type="button" aria-label="clarusjs devtools" aria-expanded="false" title="clarusjs devtools (Alt+Shift+D)">cl</button>
<aside aria-label="clarusjs devtools" hidden>
  <header><strong>clarusjs</strong><button class="pick" type="button" aria-pressed="false" title="Pick a component on the page (Escape leaves; Alt-click opens its file)">Pick</button></header>
  <ul class="tree" aria-label="Components"></ul>
  <section class="details" aria-label="Selected component"><p>Select a component, or pick one on the page.</p></section>
</aside>
<div class="outline" hidden></div><div class="label" hidden></div>`
  document.body.append(host)
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!
  const toggle = $<HTMLButtonElement>('.toggle'), drawer = $<HTMLElement>('aside'), pick = $<HTMLButtonElement>('.pick')
  const list = $<HTMLUListElement>('.tree'), details = $<HTMLElement>('.details'), outline = $<HTMLElement>('.outline'), label = $<HTMLElement>('.label')

  let scopes: Record<string, string> = {}
  let shipped: Record<string, number> | null = null
  let tree = buildTree(document.body, scopes, (el) => el === host)
  let selected: Element | undefined // the selected node's first element: nodes are made again on each rebuild
  let picking = false

  // The button: where it was left, draggable, a click opens the drawer.
  const saved = (() => { try { return JSON.parse(localStorage.getItem(POSITION) ?? 'null') as { x: number; y: number } | null } catch { return null } })()
  const place = (x: number, y: number) => {
    x = Math.max(0, Math.min(innerWidth - 40, x)); y = Math.max(0, Math.min(innerHeight - 40, y))
    Object.assign(toggle.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' })
  }
  if (saved) place(saved.x, saved.y)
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
    drawer.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    if (!open) return setPicking(false), void (outline.hidden = true)
    // What the dev server knows: each scope id's file, and each island's size in the last build (if any).
    call<Record<string, string>>('components').then((s) => { scopes = s; render() }, () => {})
    call<Record<string, number> | null>('shipped', location.pathname).then((s) => { shipped = s; render() }, () => {})
    render()
  }
  const setPicking = (on: boolean) => {
    picking = on
    pick.setAttribute('aria-pressed', String(on))
    label.hidden = true
    if (!on) highlight(selected && tree.nearest(selected))
  }
  pick.addEventListener('click', () => setPicking(!picking))

  const highlight = (node: TreeNode | undefined, text?: string) => {
    const b = node && box(node.elements)
    outline.hidden = !b
    if (b) Object.assign(outline.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` })
    label.hidden = !b || text === undefined
    if (b && text !== undefined) {
      label.textContent = text
      Object.assign(label.style, { left: `${b.left}px`, top: `${Math.max(0, b.top - 22)}px` })
    }
  }

  const select = (node: TreeNode | undefined) => {
    selected = node?.elements[0]
    render()
  }

  const render = () => {
    if (drawer.hidden) return
    tree = buildTree(document.body, scopes, (el) => el === host)
    const current = selected && tree.nearest(selected)
    const item = (n: TreeNode): HTMLLIElement => {
      const li = document.createElement('li')
      const b = document.createElement('button')
      b.type = 'button'
      b.title = n.file ?? 'a component the dev server doesn\'t know'
      b.append(nameOf(n), Object.assign(document.createElement('span'), { className: 'badge', textContent: badgeOf(n) }))
      if (n === current) b.setAttribute('aria-current', 'true')
      b.addEventListener('click', () => select(n))
      b.addEventListener('mouseenter', () => { if (!picking) highlight(n) })
      b.addEventListener('mouseleave', () => { if (!picking) highlight(selected && tree.nearest(selected)) })
      li.append(b)
      if (n.children.length) {
        const ul = document.createElement('ul')
        ul.append(...n.children.map(item))
        li.append(ul)
      }
      return li
    }
    list.replaceChildren(...tree.roots.map(item))
    details.replaceChildren(...(current ? describe(current) : [Object.assign(document.createElement('p'), { textContent: 'Select a component, or pick one on the page.' })]))
    if (!picking) highlight(current)
  }

  const describe = (n: TreeNode): Node[] => {
    const h = Object.assign(document.createElement('h2'), { textContent: n.file ?? 'a component the dev server doesn\'t know' })
    const out: Node[] = [h, Object.assign(document.createElement('p'), { className: 'badge', textContent: badgeOf(n) })]
    if (n.file) {
      const open = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Open in editor' })
      open.addEventListener('click', () => openInEditor(n.file!))
      out.push(open)
    }
    if (!n.island) return out
    const dl = document.createElement('dl')
    const row = (term: string, value: string, id?: string) => {
      const pre = Object.assign(document.createElement('pre'), { textContent: value })
      if (id) pre.dataset.testid = id
      dl.append(Object.assign(document.createElement('dt'), { textContent: term }), Object.assign(document.createElement('dd'), {}))
      dl.lastElementChild!.append(pre)
    }
    row('Props', show(n.island.props), 'props')
    row('Server state', show(n.island.state), 'state')
    row('Live state (read-only)', show(n.island.live), 'live')
    const size = n.name && shipped?.[n.name]
    row('Ships JS', typeof size === 'number' ? `${size} B gzip, in the last build` : 'yes: it is an island (build to see its size)')
    out.push(dl)
    return out
  }

  // The picker: hover names the nearest component, a click selects it, Alt-click opens its file, Escape leaves.
  const target = (e: Event) => {
    const el = e.composedPath()[0]
    return el instanceof Element && el !== host && !host.contains(el) ? el : undefined
  }
  addEventListener('pointermove', (e) => {
    if (!picking) return
    const el = target(e)
    const node = el && tree.nearest(el)
    highlight(node, node && (node.file ?? 'a component the dev server doesn\'t know'))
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
    const node = tree.nearest(el)
    if (!node) return
    if (e.altKey) return void (node.file && openInEditor(node.file))
    setPicking(false)
    select(node)
  }, true)
  addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && e.code === 'KeyD') return e.preventDefault(), setOpen(drawer.hidden !== false)
    if (e.key !== 'Escape') return
    if (picking) setPicking(false)
    else if (!drawer.hidden && root.activeElement) setOpen(false), toggle.focus() // focus in the devtools
  })

  // Rebuilt after anything changes the page: a navigation or fragment swap, HMR, an island attaching or updating.
  let queued = false
  new MutationObserver(() => {
    if (queued || drawer.hidden) return
    queued = true
    requestAnimationFrame(() => { queued = false; render() })
  }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  addEventListener('resize', () => render())
  addEventListener('scroll', () => { if (!picking) highlight(selected && tree.nearest(selected)) }, true)
}

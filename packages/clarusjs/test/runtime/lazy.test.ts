// @vitest-environment happy-dom
// #17: lazy attach (idle / visible / interaction) and replay of events that happen before attach.
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

const counterSrc = readFileSync(`${import.meta.dirname}/../fixtures/counter.tscl`, 'utf8')
const formSrc = `<script>let sent = state(0)</script>
<div>
<form (submit)="$event.preventDefault(); sent++"><input name="q"><button type="submit">go</button></form><p class="sent">{{ sent }}</p>
</div>`

async function page(pageSrc: string) {
  const deps = {
    './counter.tscl': compile(counterSrc, { file: 'counter.tscl', target: 'server', clientUrl: '/counter.js' }).code,
    './form.tscl': compile(formSrc, { file: 'form.tscl', target: 'server', clientUrl: '/form.js' }).code,
  }
  const { render } = await importCode(compile(pageSrc, { file: 'pages/page.tscl', target: 'server' }).code, 'lazy-page', deps)
  document.body.innerHTML = render()
  return {
    counter: await importCode(compile(counterSrc, { file: 'counter.tscl', target: 'client' }).code, 'lazy-counter'),
    form: await importCode(compile(formSrc, { file: 'form.tscl', target: 'client' }).code, 'lazy-form'),
  }
}
const flush = () => new Promise((r) => setTimeout(r, 0))
const button = () => document.querySelector('cl-island[c="counter"] button') as HTMLElement

beforeEach(() => { document.body.innerHTML = '' })
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

test('attach="…" is written to the island as a; load is the default and writes nothing', async () => {
  await page(`@import counter from './counter.tscl'\n<div>\n<counter attach="visible" /><counter />\n</div>`)
  const [lazy, eager] = document.querySelectorAll('cl-island')
  expect(lazy!.getAttribute('a')).toBe('visible')
  expect(eager!.hasAttribute('a')).toBe(false)
})

test('an invalid attach value is a located build error', () => {
  let err: ClarusError | undefined
  try { compile(`@import counter from './counter.tscl'\n<counter attach="soon" />`, { file: 'x.tscl', target: 'server' }) } catch (e) { err = e as ClarusError }
  expect(err?.message).toMatch(/^x\.tscl:2:10 .*attach must be one of load, idle, visible, interaction/)
})

test('attach on a component without a script fails when rendering', async () => {
  const plain = compile('<p>static</p>', { file: 'plain.tscl', target: 'server' }).code
  const { render } = await importCode(compile(`@import plain from './plain.tscl'\n<plain attach="idle" />`, { file: 'pages/page.tscl', target: 'server' }).code, 'lazy-plain', { './plain.tscl': plain })
  expect(() => render()).toThrow(/<plain> has no <script>, so attach="idle" does nothing/)
})

test('attach on a component whose script only declares says why it ships nothing', async () => {
  const src = `<script lang="ts">\n  import { useId } from 'clarusjs/runtime'\n  type P = { label: string }\n  const { label } = defProps<P>()\n  const id = useId()\n</script>\n<p [id]="id">{{ label }}</p>`
  const plain = compile(src, { file: 'plain.tscl', target: 'server' }).code
  const { render } = await importCode(compile(`@import plain from './plain.tscl'\n<plain label="x" attach="idle" />`, { file: 'pages/page.tscl', target: 'server' }).code, 'lazy-declares', { './plain.tscl': plain })
  expect(() => render()).toThrow(/<plain> only declares, so attach="idle" does nothing/)
})

test('interaction: nothing loads until the island is used, then the first click is replayed once', async () => {
  const mods = await page(`@import counter from './counter.tscl'\n<counter attach="interaction" />`)
  const load = vi.fn(async () => mods.counter)
  await attachAll(document, load)
  expect(load).not.toHaveBeenCalled()
  button().click()
  await flush(); await flush()
  expect(load).toHaveBeenCalledTimes(1)
  expect(button().textContent).toBe('Clicked 1 times (double: 2)')
})

// #1024: the click's target was the icon (an <svg> or a <path> in it), which has no click(): the replay did nothing.
test('a click on an SVG icon inside a button before attach is replayed on the button', async () => {
  const iconSrc = `<script>let n = state(0)</script>
<button (click)="n++"><svg viewBox="0 0 1 1"><path d="M0 0h1"/></svg><span>{{ n }}</span></button>`
  const { render } = await importCode(compile(`@import icon from './icon.tscl'\n<icon attach="interaction" />`, { file: 'pages/page.tscl', target: 'server' }).code, 'lazy-icon-page', {
    './icon.tscl': compile(iconSrc, { file: 'icon.tscl', target: 'server', clientUrl: '/icon.js' }).code,
  })
  document.body.innerHTML = render()
  const mod = await importCode(compile(iconSrc, { file: 'icon.tscl', target: 'client' }).code, 'lazy-icon')
  await attachAll(document, async () => mod)
  document.querySelector('path')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  await flush(); await flush()
  expect(document.querySelector('button span')!.textContent).toBe('1')
})

// PR #1027 review: one rule for every held click or submit: delivered once, after attach, with its real target.
async function iconIsland(src: string, name: string) {
  const { render } = await importCode(compile(`@import icon from './icon.tscl'\n<div class="outer"><icon attach="interaction" /></div>`, { file: 'pages/page.tscl', target: 'server' }).code, `${name}-page`, {
    './icon.tscl': compile(src, { file: 'icon.tscl', target: 'server', clientUrl: '/icon.js' }).code,
  })
  document.body.innerHTML = render()
  const mod = await importCode(compile(src, { file: 'icon.tscl', target: 'client' }).code, name)
  await attachAll(document, async () => mod)
}

test('a held icon click is replayed on the icon: a (click.self) on its button does not run, its (click) runs once', async () => {
  await iconIsland(`<script>let n = state(0); let s = state(0); let t = state('')</script>
<button (click.self)="s++" (click)="n++; t = $event.target.tagName"><svg viewBox="0 0 1 1"><path d="M0 0h1"/></svg><i>{{ n }}</i><b>{{ s }}</b><u>{{ t }}</u></button>`, 'lazy-self')
  document.querySelector('path')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  await flush(); await flush()
  expect(document.querySelector('button i')!.textContent).toBe('1')
  expect(document.querySelector('button b')!.textContent).toBe('0')
  expect(document.querySelector('button u')!.textContent!.toLowerCase()).toBe('path')
})

test('a listener outside the island sees a held click once (the replay), for an HTML or an SVG target', async () => {
  for (const sel of ['i', 'path']) {
    await iconIsland(`<script>let n = state(0)</script>
<button (click)="n++"><svg viewBox="0 0 1 1"><path d="M0 0h1"/></svg><i>{{ n }}</i></button>`, `lazy-outer-${sel}`)
    const seen: EventTarget[] = []
    document.querySelector('.outer')!.addEventListener('click', (e) => seen.push(e.target!))
    document.querySelector(sel)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await flush(); await flush()
    expect(seen).toEqual([document.querySelector(sel)])
    expect(document.querySelector('button i')!.textContent).toBe('1')
  }
})

test('a listener outside the island sees a held submit once (the replay)', async () => {
  const mods = await page(`@import form from './form.tscl'\n<div class="outer"><form attach="interaction" /></div>`)
  await attachAll(document, async () => mods.form)
  const seen = vi.fn()
  document.querySelector('.outer')!.addEventListener('submit', seen)
  document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  await flush(); await flush()
  expect(seen).toHaveBeenCalledTimes(1)
  expect(document.querySelector('.sent')!.textContent).toBe('1')
})

test('a click while the chunk is still loading is replayed after attach (load mode)', async () => {
  const mods = await page(`@import counter from './counter.tscl'\n<counter />`)
  let release!: () => void
  const pending = attachAll(document, () => new Promise((r) => { release = () => r(mods.counter) }))
  button().click()
  button().click()
  release()
  await pending
  await flush()
  expect(button().textContent).toBe('Clicked 2 times (double: 4)')
})

test('a form submitted before attach does not navigate, and its submit handler runs once after attach', async () => {
  const mods = await page(`@import form from './form.tscl'\n<form attach="interaction" />`)
  await attachAll(document, async () => mods.form)
  const formEl = document.querySelector('form')!
  const submit = new Event('submit', { bubbles: true, cancelable: true })
  formEl.dispatchEvent(submit)
  expect(submit.defaultPrevented).toBe(true)
  await flush(); await flush()
  expect(document.querySelector('.sent')!.textContent).toBe('1')
})

// #1063 review: a script's requestSubmit(button) before attach lost its submitter (the button's name and value) on replay.
test('a held requestSubmit(button) is replayed with its submitter', async () => {
  const mods = await page(`@import form from './form.tscl'\n<form attach="interaction" />`)
  await attachAll(document, async () => mods.form)
  const formEl = document.querySelector('form')!
  const btn = formEl.querySelector('button')!
  const by: unknown[] = []
  const seen = (e: Event) => by.push((e as SubmitEvent).submitter)
  document.addEventListener('submit', seen)
  formEl.requestSubmit(btn)
  await flush(); await flush()
  document.removeEventListener('submit', seen)
  expect(document.querySelector('.sent')!.textContent).toBe('1')
  expect(by).toEqual([btn])
})

test('idle: attaches once the browser is idle', async () => {
  let idle!: () => void
  vi.stubGlobal('requestIdleCallback', (cb: () => void) => { idle = cb; return 1 })
  const mods = await page(`@import counter from './counter.tscl'\n<counter attach="idle" />`)
  const load = vi.fn(async () => mods.counter)
  void attachAll(document, load)
  await flush()
  expect(load).not.toHaveBeenCalled()
  idle()
  await flush(); await flush()
  expect(load).toHaveBeenCalledTimes(1)
})

test('visible: watches what the island holds, not <cl-island> itself (display: contents has no box, so it never intersects)', async () => {
  const watched: Element[] = []
  vi.stubGlobal('IntersectionObserver', class {
    observe(el: Element) { watched.push(el) }
    disconnect() {}
  })
  const mods = await page(`@import counter from './counter.tscl'\n<counter attach="visible" />`)
  void attachAll(document, vi.fn(async () => mods.counter))
  await flush()
  const island = document.querySelector('cl-island')!
  expect(watched.length).toBeGreaterThan(0)
  expect(watched).not.toContain(island)
  expect(watched.every((el) => island.contains(el))).toBe(true)
})

test('visible: attaches when the island scrolls into view', async () => {
  let report!: (entries: { isIntersecting: boolean }[]) => void
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { report = cb }
    observe() {}
    disconnect() {}
  })
  const mods = await page(`@import counter from './counter.tscl'\n<counter attach="visible" />`)
  const load = vi.fn(async () => mods.counter)
  void attachAll(document, load)
  await flush()
  report([{ isIntersecting: false }])
  expect(load).not.toHaveBeenCalled()
  report([{ isIntersecting: true }])
  await flush(); await flush()
  expect(load).toHaveBeenCalledTimes(1)
})

test('#1224: an island under an app-set [inert] ancestor attaches, at load and when idle', async () => {
  const attached: string[] = []
  document.body.innerHTML = '<aside inert><cl-island c="now" src="/now.js"><p>now</p></cl-island><cl-island c="later" src="/later.js" a="idle"><p>later</p></cl-island></aside>'
  const idle: (() => void)[] = []
  vi.stubGlobal('requestIdleCallback', (fn: () => void) => idle.push(fn))
  await attachAll(document, async () => ({ attach: (el: Element) => { attached.push(el.getAttribute('c')!) } }))
  expect(attached).toEqual(['now'])
  idle.forEach((fn) => fn())
  await flush()
  expect(attached).toEqual(['now', 'later'])
  expect(document.querySelectorAll('cl-island[data-cl-ready]')).toHaveLength(2)
})

test('typed before attach is kept: a field already changed is not reset to state at attach, and the replay writes it', async () => {
  const src = `<script>let name = state('start'); let note = state('')</script>
<div>
<input class="name" [(value)]="name"><textarea class="note" [(value)]="note"></textarea><p class="out">{{ name }}|{{ note }}</p>
</div>`
  const { render } = await importCode(compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }).code, 'lazy-typed-s')
  const client = await importCode(compile(src, { file: 'f.tscl', target: 'client' }).code, 'lazy-typed-c')
  const { render: pageRender } = await importCode(compile(`@import f from './f.tscl'\n<f attach="interaction" />`, { file: 'pages/page.tscl', target: 'server' }).code, 'lazy-typed-p', { './f.tscl': compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }).code })
  void render
  document.body.innerHTML = pageRender()
  await attachAll(document, async () => client)
  const name = document.querySelector<HTMLInputElement>('.name')!
  const note = document.querySelector<HTMLTextAreaElement>('.note')!
  name.focus()
  name.value = 'typed'
  name.dispatchEvent(new Event('input', { bubbles: true }))
  note.value = 'a note'
  note.dispatchEvent(new Event('input', { bubbles: true }))
  await flush(); await flush()
  expect([name.value, note.value]).toEqual(['typed', 'a note'])
  expect(document.querySelector('.out')!.textContent).toBe('typed|a note')
})

test('review: a field the browser filled before attach (form restore, autofill: no input event) writes its value to state', async () => {
  const src = `<script>let name = state('')</script>
<div>
<input class="name" [(value)]="name"><p class="out">{{ name }}</p>
</div>`
  const client = await importCode(compile(src, { file: 'g.tscl', target: 'client' }).code, 'lazy-restored-c')
  const { render } = await importCode(compile(src, { file: 'g.tscl', target: 'server', clientUrl: '/g.js' }).code, 'lazy-restored-s')
  document.body.innerHTML = render({})
  document.querySelector<HTMLInputElement>('.name')!.value = 'restored'
  await attachAll(document, async () => client)
  await flush(); await flush()
  expect(document.querySelector('.out')!.textContent).toBe('restored')
})

test('PR #647 review: a field typed in before attach runs its (input) handler once, not twice (replay, then a sync)', async () => {
  const src = `<script>let name = state(''); let runs = state(0)</script>
<div>
<input class="name" [(value)]="name" (input)="runs++"><p class="out">{{ runs }}</p>
</div>`
  const client = await importCode(compile(src, { file: 'h.tscl', target: 'client' }).code, 'lazy-once-c')
  const { render: pageRender } = await importCode(compile(`@import h from './h.tscl'\n<h attach="interaction" />`, { file: 'pages/page.tscl', target: 'server' }).code, 'lazy-once-p', { './h.tscl': compile(src, { file: 'h.tscl', target: 'server', clientUrl: '/h.js' }).code })
  document.body.innerHTML = pageRender()
  await attachAll(document, async () => client)
  const name = document.querySelector<HTMLInputElement>('.name')!
  name.value = 'typed'
  name.dispatchEvent(new Event('input', { bubbles: true }))
  await flush(); await flush()
  expect(document.querySelector('.out')!.textContent).toBe('1')
})

test('PR #647 review: a restored field reaches state before a replayed submit runs', async () => {
  const src = `<script>let name = state(''); let sent = state('')</script>
<div>
<form (submit)="$event.preventDefault(); sent = name"><input class="name" [(value)]="name"><button type="submit">go</button></form><p class="out">{{ sent }}</p>
</div>`
  const client = await importCode(compile(src, { file: 'k.tscl', target: 'client' }).code, 'lazy-submit-c')
  const { render: pageRender } = await importCode(compile(`@import k from './k.tscl'\n<k attach="interaction" />`, { file: 'pages/page.tscl', target: 'server' }).code, 'lazy-submit-p', { './k.tscl': compile(src, { file: 'k.tscl', target: 'server', clientUrl: '/k.js' }).code })
  document.body.innerHTML = pageRender()
  document.querySelector<HTMLInputElement>('.name')!.value = 'restored' // the browser restored it: no input event
  await attachAll(document, async () => client)
  document.querySelector<HTMLButtonElement>('button')!.click() // held, then replayed after attach
  await flush(); await flush()
  expect(document.querySelector('.out')!.textContent).toBe('restored')
})

// #923: a chunk deleted by a deploy, or first needed offline: the held click or submit was dropped.
test('a chunk that fails to load: what was held back happens as it would without the island (the click is not lost)', async () => {
  vi.stubGlobal('navigator', { ...navigator, onLine: false }) // first needed offline; online, a form's submit still posts (below)
  await page(`@import form from './form.tscl'\n<form attach="interaction" />`)
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, async () => { throw new TypeError('Failed to fetch dynamically imported module') })
  const formEl = document.querySelector('form')!
  const natively = vi.fn((e: Event) => e.preventDefault()) // a listener after the loader's: sees the native submit
  const first = new Event('submit', { bubbles: true, cancelable: true })
  formEl.dispatchEvent(first)
  expect(first.defaultPrevented).toBe(true) // held while the chunk loads
  document.addEventListener('submit', natively)
  await flush(); await flush()
  expect(natively).toHaveBeenCalledTimes(1) // submitted again, now not held: the browser posts the form
  document.removeEventListener('submit', natively)
  error.mockRestore()
})

test('an island whose attach throws: what was held back happens as it would without the island', async () => {
  await page(`@import form from './form.tscl'\n<form attach="interaction" />`)
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, async () => ({ attach() { throw new Error('broken') } }))
  const formEl = document.querySelector('form')!
  const first = new Event('submit', { bubbles: true, cancelable: true })
  formEl.dispatchEvent(first)
  expect(first.defaultPrevented).toBe(true)
  const natively = vi.fn((e: Event) => e.preventDefault())
  document.addEventListener('submit', natively)
  await flush(); await flush()
  expect(document.querySelector('cl-island')!.hasAttribute('data-cl-error')).toBe(true)
  expect(natively).toHaveBeenCalledTimes(1)
  document.removeEventListener('submit', natively)
  error.mockRestore()
})

test('an attach that throws after wiring a handler: the wiring is undone, so the replay is native, not that handler', async () => {
  const { onDispose } = await import('../../src/runtime/signals.ts')
  await page(`@import form from './form.tscl'\n<form attach="interaction" />`)
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  let handled = 0
  await attachAll(document, async () => ({
    attach(el: Element) {
      const f = el.querySelector('form')!
      const h = (e: Event) => { handled++; e.preventDefault() }
      f.addEventListener('submit', h)
      onDispose(() => f.removeEventListener('submit', h))
      throw new Error('broken after wiring')
    },
  }))
  document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  const natively = vi.fn((e: Event) => { expect(e.defaultPrevented).toBe(false); e.preventDefault() })
  document.addEventListener('submit', natively)
  await flush(); await flush()
  expect(handled).toBe(0)
  expect(natively).toHaveBeenCalledTimes(1)
  document.removeEventListener('submit', natively)
  error.mockRestore()
})

test('an attach whose deferred wiring (a [use] behaviour) throws: the wiring is undone too, so the replay is native', async () => {
  const { afterWiring, onDispose } = await import('../../src/runtime/signals.ts')
  await page(`@import form from './form.tscl'\n<form attach="interaction" />`)
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  let handled = 0
  await attachAll(document, async () => ({
    attach(el: Element) {
      const f = el.querySelector('form')!
      const h = (e: Event) => { handled++; e.preventDefault() }
      f.addEventListener('submit', h)
      onDispose(() => f.removeEventListener('submit', h))
      afterWiring(() => { throw new Error('behaviour broke') })
    },
  }))
  document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  const natively = vi.fn((e: Event) => { expect(e.defaultPrevented).toBe(false); e.preventDefault() })
  document.addEventListener('submit', natively)
  await flush(); await flush()
  expect(handled).toBe(0)
  expect(natively).toHaveBeenCalledTimes(1)
  document.removeEventListener('submit', natively)
  error.mockRestore()
})

// #834 P3: only what the island handles waits for it. A plain link in it navigates at once, not after the chunk loads
// (or, idle, after the page is idle).
test('#834: before attach, a plain link in the island is not held; a (click) button is held and replayed once', async () => {
  const navSrc = `<script>let n = state(0)</script>
<nav><a href="/next">next</a><button (click)="n++">{{ n }}</button></nav>`
  const { render } = await importCode(compile(`@import nav from './nav.tscl'\n<nav />`, { file: 'pages/page.tscl', target: 'server' }).code, 'hold-page', {
    './nav.tscl': compile(navSrc, { file: 'nav.tscl', target: 'server', clientUrl: '/nav.js' }).code,
  })
  document.body.innerHTML = render()
  const mod = await importCode(compile(navSrc, { file: 'nav.tscl', target: 'client' }).code, 'hold-nav')
  let release!: () => void
  const pending = attachAll(document, () => new Promise((r) => { release = () => r(mod) }))
  const outside = vi.fn()
  document.body.addEventListener('click', outside)
  const link = new MouseEvent('click', { bubbles: true, cancelable: true })
  document.querySelector('a')!.dispatchEvent(link)
  expect(link.defaultPrevented).toBe(false) // the link navigates now
  expect(outside).toHaveBeenCalledTimes(1) // and a router's listener sees it
  const press = new MouseEvent('click', { bubbles: true, cancelable: true })
  document.querySelector('button')!.dispatchEvent(press)
  expect(press.defaultPrevented).toBe(true)
  expect(outside).toHaveBeenCalledTimes(1)
  release()
  await pending
  await flush()
  expect(document.querySelector('button')!.textContent).toBe('1')
  expect(outside).toHaveBeenCalledTimes(2) // the button's replay; the link's click is not replayed
})

// #923: online, a chunk that fails to load is most likely one a deploy removed (this tab is from before it): the page
// reloads once, to the new build, unless what was held would go on natively (a submit, a click in a form or link:
// replayed, above). Once per URL per tab session, so a chunk that's really missing doesn't reload forever.
test('#923: online, an island whose chunk fails to load reloads the page once; offline, or the second time, it doesn\'t', async () => {
  const reload = vi.fn()
  vi.stubGlobal('location', Object.assign(new URL(location.href), { reload }))
  sessionStorage.clear()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const fail = async () => { throw new TypeError('Failed to fetch dynamically imported module') }
  for (const [online, times] of [[false, 0], [true, 1], [true, 1]] as const) {
    vi.stubGlobal('navigator', { ...navigator, onLine: online })
    await page(`@import counter from './counter.tscl'\n<counter attach="interaction" />`)
    await attachAll(document, fail)
    button().click()
    await flush(); await flush()
    expect([online, reload.mock.calls.length]).toEqual([online, times])
  }
  // A submit is replayed (the form posts), never reloaded over
  reload.mockClear(); sessionStorage.clear()
  await page(`@import form from './form.tscl'\n<form attach="interaction" />`)
  await attachAll(document, fail)
  document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  await flush(); await flush()
  expect(reload).not.toHaveBeenCalled()
  error.mockRestore()
})

// #1711 review: the reload is for the page the island is on: one that left (a navigation took its page away) while its
// import failed reloads nothing. Recording stops first, so a reload a beforeunload handler cancels leaves the island's
// native fallback working. Each URL reloads once per tab session, however many others did meanwhile.
test('#1711 review: no reload for an island that left; recording stopped first; once per URL, not per last URL', async () => {
  const reload = vi.fn()
  const loc = Object.assign(new URL('http://x/a'), { reload })
  vi.stubGlobal('location', loc)
  vi.stubGlobal('navigator', { ...navigator, onLine: true })
  sessionStorage.clear()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  // left before its import failed
  await page(`@import counter from './counter.tscl'\n<counter attach="interaction" />`)
  let fail!: (e: unknown) => void
  await attachAll(document, () => new Promise((_, no) => (fail = no)))
  button().click()
  document.querySelector('cl-island')!.remove()
  fail(new TypeError('Failed to fetch dynamically imported module'))
  await flush(); await flush()
  expect(reload).not.toHaveBeenCalled()
  // a, b, a: two reloads, and recording stopped after each (the island's click goes natively after)
  for (const href of ['http://x/a', 'http://x/b', 'http://x/a']) {
    loc.href = href
    await page(`@import counter from './counter.tscl'\n<counter attach="interaction" />`)
    await attachAll(document, async () => { throw new TypeError('Failed to fetch dynamically imported module') })
    button().click()
    await flush(); await flush()
    const later = new MouseEvent('click', { bubbles: true, cancelable: true })
    button().dispatchEvent(later)
    expect(later.defaultPrevented).toBe(false) // not held: the recording is gone
  }
  expect(reload).toHaveBeenCalledTimes(2)
  error.mockRestore()
})

// #1711 review: an island @transition marks as leaving (data-cl-ready before it attached) is still in the page while
// it animates out: its import failing reloads nothing, and its recording stops
test('#1711 review: no reload for an island leaving under @transition', async () => {
  const reload = vi.fn()
  vi.stubGlobal('location', Object.assign(new URL('http://x/leaving'), { reload }))
  vi.stubGlobal('navigator', { ...navigator, onLine: true })
  sessionStorage.clear()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await page(`@import counter from './counter.tscl'\n<counter attach="interaction" />`)
  let fail!: (e: unknown) => void
  await attachAll(document, () => new Promise((_, no) => (fail = no)))
  button().click()
  document.querySelector('cl-island')!.setAttribute('data-cl-ready', '') // as neutralise() marks it
  fail(new TypeError('Failed to fetch dynamically imported module'))
  await flush(); await flush()
  expect(reload).not.toHaveBeenCalled()
  const later = new MouseEvent('click', { bubbles: true, cancelable: true })
  button().dispatchEvent(later)
  expect(later.defaultPrevented).toBe(false) // not held
  error.mockRestore()
})

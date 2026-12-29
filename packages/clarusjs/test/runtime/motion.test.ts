// @vitest-environment happy-dom
// Motion phase 2: clarusjs/motion's transitionBlock, the browser side of @transition (Vue's enter/leave classes).
// Frames and animations are under the test's control: requestAnimationFrame queues, getAnimations returns what the
// test resolves.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { blocks, marked } from '../../src/runtime/dom.ts'
import { importCode } from '../helpers.ts'

let frames: (() => void)[] = []
let running: Map<Element, { finished: Promise<void>; finish(): void; effect: { target: Element; getComputedTiming(): { endTime: number } } }[]>
// Calls to the page's getAnimations() and to an element's (#912: one per element is quadratic in Chromium).
let calls: { document: number; element: number }
beforeEach(() => {
  frames = []
  running = new Map()
  calls = { document: 0, element: 0 }
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => frames.push(fn))
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  ;(Element.prototype as unknown as { getAnimations: () => unknown[] }).getAnimations = function (this: Element) { calls.element++; return running.get(this) ?? [] }
  ;(document as unknown as { getAnimations: () => unknown[] }).getAnimations = () => { calls.document++; return [...running.values()].flat().filter((a) => a.effect.target.isConnected) }
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

/** Run the frames queued so far (and the ones they queue), `n` rounds. As browsers do, microtasks run after each
 * callback (#912 review: a batch that only holds when callbacks run back to back isn't one). */
async function frame(n = 2) {
  for (let r = 0; r < n; r++) {
    const now = frames
    frames = []
    for (const f of now) { f(); for (let i = 0; i < 20; i++) await Promise.resolve() }
  }
  await new Promise((done) => setTimeout(done, 0))
}
/** An animation on `el` the test finishes (an infinite one never does). */
function animate(el: Element, endTime = 1000) {
  let finish!: () => void
  const a = { finished: new Promise<void>((done) => (finish = done)), finish: () => finish(), effect: { target: el, getComputedTiming: () => ({ endTime }) } }
  running.set(el, [...(running.get(el) ?? []), a])
  return a
}
const settle = () => new Promise((done) => setTimeout(done, 0))
/** With fake timers: `ms` of time, then the promise hops that follow (a race, the classes off, the removal). */
async function after(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  for (let i = 0; i < 10; i++) await Promise.resolve()
}
/** With fake timers: let the click's effect run, then two frames. */
async function fakeFrame() {
  await vi.advanceTimersByTimeAsync(0)
  frames.splice(0).forEach((f) => f())
  frames.splice(0).forEach((f) => f())
  await vi.advanceTimersByTimeAsync(0)
}

async function mount(source: string, props = {}) {
  const server = compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code
  const client = compile(source, { file: 'x.tscl', target: 'client' }).code
  const s = await importCode(server, 'motion-s')
  const c = await importCode(client, 'motion-c')
  document.body.innerHTML = s.render(props)
  const island = document.querySelector('cl-island')!
  c.attach(island, props)
  return island
}
const toggle = (island: Element) => (island.querySelector('button.toggle') as HTMLElement).click()
const component = (wrapper: string, initial = true) => `<script>
  let open = state(${initial})
  let clicks = state(0)
</script>
<div>
  <button type="button" class="toggle" (click)="open = !open">Toggle</button>
  ${wrapper}
</div>
`
const fade = (opts = '') => component(`@transition ('fade'${opts ? `, ${opts}` : ''}) { @if (open) { <p class="panel">A</p> } }`, false)

test('enter: -enter-from and -enter-active, then -enter-active and -enter-to after a frame, then none once it ends', async () => {
  const island = await mount(fade())
  toggle(island)
  const p = island.querySelector('p.panel')!
  expect([...p.classList]).toEqual(['panel', 'fade-enter-from', 'fade-enter-active'])
  const a = animate(p)
  await frame()
  expect([...p.classList]).toEqual(['panel', 'fade-enter-active', 'fade-enter-to'])
  a.finish()
  await settle()
  expect([...p.classList]).toEqual(['panel'])
})

test('leave: the node stays, made inert and stripped of the island\'s markers, with the leave classes; removed when it ends', async () => {
  const island = await mount(component("@transition ('fade') { @if (open) { <p class=\"panel\" (click)=\"clicks++\">{{ clicks }}</p> } }"))
  const p = island.querySelector('p.panel')!
  toggle(island)
  expect(p.isConnected).toBe(true)
  expect(p.hasAttribute('inert')).toBe(true)
  expect(p.getAttribute('aria-hidden')).toBe('true')
  expect([...p.attributes].map((x) => x.name).filter((n) => n.startsWith('data-cl-'))).toEqual([])
  const walker = document.createTreeWalker(p, NodeFilter.SHOW_COMMENT)
  expect(walker.nextNode()).toBe(null)
  expect([...p.classList]).toEqual(['panel', 'fade-leave-from', 'fade-leave-active'])
  const a = animate(p)
  await frame()
  expect([...p.classList]).toEqual(['panel', 'fade-leave-active', 'fade-leave-to'])
  a.finish()
  await settle()
  expect(p.isConnected).toBe(false)
})

test('A, B, then A again while the first A is still leaving: the island finds the new A, not the leaving copy', async () => {
  const island = await mount(component("@transition ('fade') { @if (open) { <p class=\"a\" (click)=\"clicks++\">A {{ clicks }}</p> } @else { <p class=\"b\">B</p> } }"))
  const first = island.querySelector('p.a')!
  const index = first.getAttribute('data-cl-e')
  animate(first)
  toggle(island) // A leaves, B enters
  await settle()
  toggle(island) // B leaves, a new A enters: the first one, still leaving, goes at once (#909: no stacked copies)
  await settle()
  const copies = [...island.querySelectorAll('p.a')]
  expect(copies).toHaveLength(1)
  expect(first.isConnected).toBe(false)
  const fresh = copies[0]!
  expect(blocks(island)).toHaveLength(1)
  expect(marked(island, "e" + index)).toBe(fresh)
  // Wired once: a click on the new A counts once.
  ;(fresh as HTMLElement).click()
  await settle()
  expect(fresh.textContent).toBe('A 1')
})

test('nothing running: the leaving node goes right after its frame; an animation that never ends goes after 5 s', async () => {
  const island = await mount(component("@transition ('fade') { @if (open) { <p class=\"panel\">A</p> } }"))
  const p = island.querySelector('p.panel')!
  toggle(island)
  await frame()
  await settle()
  expect(p.isConnected).toBe(false)

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  toggle(island) // back in
  await fakeFrame()
  const q = island.querySelector('p.panel')!
  animate(q) // an animation that never ends
  toggle(island) // out again
  await fakeFrame()
  await after(4999)
  expect(q.isConnected).toBe(true)
  await after(1)
  expect(q.isConnected).toBe(false)
})

test('hooks run in order; onEnter(el, done) waits for done', async () => {
  const calls: string[] = []
  let finish!: () => void
  ;(globalThis as Record<string, unknown>).__hooks = {
    onBeforeEnter: () => calls.push('beforeEnter'),
    onEnter: (_el: Element, done: () => void) => { calls.push('enter'); finish = done },
    onAfterEnter: () => calls.push('afterEnter'),
  }
  const island = await mount(component("@transition ('fade', globalThis.__hooks) { @if (open) { <p class=\"panel\">A</p> } }", false))
  toggle(island)
  const p = island.querySelector('p.panel')!
  expect(calls).toEqual(['beforeEnter'])
  await frame()
  expect(calls).toEqual(['beforeEnter', 'enter'])
  await settle()
  expect(p.classList.contains('fade-enter-active')).toBe(true) // waiting for done()
  finish()
  await settle()
  expect(calls).toEqual(['beforeEnter', 'enter', 'afterEnter'])
  expect(p.classList.contains('fade-enter-active')).toBe(false)
})

test('duration waits that long instead of the animations, and not at all under reduced motion; css: false adds no classes', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  const island = await mount(fade('{ duration: 300 }'))
  toggle(island)
  await vi.advanceTimersByTimeAsync(0)
  const p = island.querySelector('p.panel')!
  await fakeFrame()
  await after(299)
  expect(p.classList.contains('fade-enter-active')).toBe(true)
  await after(1)
  expect(p.classList.contains('fade-enter-active')).toBe(false)

  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  toggle(island)
  await fakeFrame()
  await after(0)
  expect(p.isConnected).toBe(false) // no 300 ms wait under reduced motion
  vi.useRealTimers()

  // #909: and nothing of its CSS starts either (it would be cut midway): the branch comes and goes with no classes
  const quick = await mount(fade('{ duration: 300 }'))
  toggle(quick)
  const q = quick.querySelector('p.panel')!
  expect([...q.classList]).toEqual(['panel'])
  vi.unstubAllGlobals()

  const bare = await mount(fade('{ css: false }'))
  toggle(bare)
  expect([...bare.querySelector('p.panel')!.classList]).toEqual(['panel'])
})

test('#909: an infinite animation inside the branch (a spinner) does not hold its enter or leave', async () => {
  const island = await mount(component(`@transition ('fade') { @if (open) { <p class="panel">A <span class="spin"></span></p> } }`))
  const p = island.querySelector('p.panel')!
  animate(p.querySelector('.spin')!, Infinity)
  const own = animate(p)
  toggle(island)
  await frame()
  await settle()
  expect(p.isConnected).toBe(true) // its own fade still runs
  own.finish()
  await settle()
  expect(p.isConnected).toBe(false)
})

test("a stateful child at the branch's top: its element children animate (a <cl-island> is display: contents)", async () => {
  const island = await mount(component("@transition ('fade') { @if (open) { <cl-island c=\"child\"><section class=\"dialog\">D</section></cl-island> } }", false))
  toggle(island)
  const section = island.querySelector('section.dialog')!
  expect(section.classList.contains('fade-enter-from')).toBe(true)
  expect(island.querySelector('cl-island cl-island, cl-island[c="child"]')!.classList.length).toBe(0)
})

test("without a name the classes are cl-'s", async () => {
  const island = await mount(component('@transition { @if (open) { <p class="panel">A</p> } }', false))
  toggle(island)
  expect(island.querySelector('p.panel')!.classList.contains('cl-enter-from')).toBe(true)
})

// --- modes, appear, interruption, child islands ---

const ab = (opts: string) => component(`@transition ('fade', ${opts}) { @if (open) { <p class="a" (click)="clicks++">A {{ clicks }}</p> } @else { <p class="b">B</p> } }`)

test("out-in: the new branch comes once the old one is gone; changes during the leave insert only the newest", async () => {
  const island = await mount(ab("{ mode: 'out-in' }"))
  const a = island.querySelector('p.a')!
  const leaving = animate(a)
  toggle(island) // A leaves; B waits
  await frame()
  expect(island.querySelector('p.b')).toBe(null)
  toggle(island) // back to A, then to B again, during the leave
  toggle(island)
  leaving.finish()
  await settle()
  await frame()
  expect(a.isConnected).toBe(false)
  expect(island.querySelectorAll('p.b')).toHaveLength(1)
  expect(island.querySelectorAll('p.a')).toHaveLength(0)
})

test('in-out: the new branch enters first, while the old one waits, unwired and inert; then the old one leaves', async () => {
  const island = await mount(ab("{ mode: 'in-out' }"))
  const a = island.querySelector('p.a')!
  toggle(island)
  const b = island.querySelector('p.b')!
  const entering = animate(b)
  await frame()
  expect(a.isConnected).toBe(true)
  expect(a.hasAttribute('inert')).toBe(true)
  expect(a.classList.contains('fade-leave-from')).toBe(false) // not leaving yet
  ;(a as HTMLElement).click()
  expect(a.textContent).toBe('A 0') // unwired
  entering.finish()
  await settle()
  expect(a.classList.contains('fade-leave-from')).toBe(true)
  await frame()
  await settle()
  expect(a.isConnected).toBe(false)
})

test('appear: the branch the server rendered enters on attach; without it, it does not', async () => {
  const shown = await mount(component("@transition ('fade', { appear: true }) { @if (open) { <p class=\"panel\">A</p> } }"))
  expect(shown.querySelector('p.panel')!.classList.contains('fade-enter-from')).toBe(true)
  const plain = await mount(component("@transition ('fade') { @if (open) { <p class=\"panel\">A</p> } }"))
  expect([...plain.querySelector('p.panel')!.classList]).toEqual(['panel'])
})

// #909-3: on appear the server-rendered element is already shown. With -from and -active added together, a CSS
// transition animated toward -from and back (a no-op enter). -from goes on, a reflow puts the element at its -from
// style at once, and only then -active; one reflow for every element appearing in that turn (rows).
test('appear: -enter-from, then one reflow, then -enter-active, for a branch and for server rows', async () => {
  const seen: string[][] = []
  const offset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!
  Object.defineProperty(document.body, 'offsetHeight', { configurable: true, get() { seen.push([...document.querySelectorAll('.panel, li')].map((e) => [...e.classList].join(' '))); return 0 } })
  try {
    const shown = await mount(component("@transition ('fade', { appear: true }) { @if (open) { <p class=\"panel\">A</p> } }"))
    const p = shown.querySelector('p.panel')!
    // at the reflow, -from only
    expect(seen).toEqual([['panel fade-enter-from']])
    expect([...p.classList]).toEqual(['panel', 'fade-enter-from', 'fade-enter-active'])
    animate(p)
    await frame()
    expect([...p.classList]).toEqual(['panel', 'fade-enter-active', 'fade-enter-to'])
    seen.length = 0
    const rows = await mount(list('{ appear: true }'))
    expect(seen).toHaveLength(1)
    expect(seen[0]!.every((c) => c === 'list-enter-from')).toBe(true)
    expect([...rows.querySelectorAll('li')].every((li) => li.classList.contains('list-enter-active'))).toBe(true)
  } finally {
    Object.defineProperty(document.body, 'offsetHeight', offset)
  }
})

test('a change while a branch is still entering cancels its enter (onEnterCancelled) and it leaves from where it is', async () => {
  const cancelled: Element[] = []
  ;(globalThis as Record<string, unknown>).__cancel = { onEnterCancelled: (el: Element) => cancelled.push(el) }
  const island = await mount(component("@transition ('fade', globalThis.__cancel) { @if (open) { <p class=\"panel\">A</p> } }", false))
  toggle(island)
  const p = island.querySelector('p.panel')!
  animate(p)
  await frame()
  expect(p.classList.contains('fade-enter-active')).toBe(true)
  toggle(island) // out, mid-enter
  expect(cancelled).toEqual([p])
  expect([...p.classList]).toEqual(['panel', 'fade-leave-from', 'fade-leave-active'])
})

test('a leaving child island that never attached is marked so the next insert does not attach it; the loader is asked to clean up after', async () => {
  const asked: ParentNode[] = []
  ;(globalThis as Record<string, unknown>).__clAttach = (root: ParentNode) => asked.push(root)
  try {
    const island = await mount(component("@transition ('fade') { @if (open) { <div class=\"box\"><cl-island c=\"later\" a=\"visible\"><p>Later</p></cl-island></div> } @else { <p class=\"b\">B</p> } }"))
    const child = island.querySelector('cl-island[c="later"]')!
    const box = island.querySelector('div.box')!
    expect(child.hasAttribute('data-cl-ready')).toBe(false)
    toggle(island)
    expect(child.hasAttribute('data-cl-ready')).toBe(true)
    const beforeRemoval = asked.length // B's insert asks too
    await frame()
    await settle()
    expect(box.isConnected).toBe(false)
    expect(asked.length).toBe(beforeRemoval + 1) // and once more after the leaving nodes go
  } finally {
    delete (globalThis as Record<string, unknown>).__clAttach
  }
})

// #1224: the loader tells a leaving branch from inert the app sets by what motion marks, not by [inert].
test('#1224: a child island waiting to attach (idle) whose branch starts leaving never attaches', async () => {
  const idle: (() => void)[] = []
  vi.stubGlobal('requestIdleCallback', (fn: () => void) => idle.push(fn))
  const island = await mount(component("@transition ('fade') { @if (open) { <div class=\"box\"><cl-island c=\"later\" src=\"/later.js\" a=\"idle\"><p>Later</p></cl-island></div> } }"))
  island.setAttribute('data-cl-ready', '') // attached above
  const attached: string[] = []
  const { attachAll } = await import('../../src/runtime/loader.ts')
  await attachAll(document, async () => ({ attach: (el: Element) => { attached.push(el.getAttribute('c')!) } }))
  const box = island.querySelector('div.box')!
  toggle(island)
  expect((box as Element & { __cl_gone?: 1 }).__cl_gone).toBe(1) // for dev island swaps (hot.ts)
  idle.forEach((fn) => fn())
  await settle()
  expect(attached).toEqual([])
})

// --- review fixes ---

test('first run: state that differs from what the server rendered (HMR, a restored state) shows the right branch, wired', async () => {
  const source = component("@transition ('fade') { @if (open) { <p class=\"a\" (click)=\"clicks++\">A {{ clicks }}</p> } @else { <p class=\"b\">B</p> } }", false)
  const server = compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code
  const client = compile(source, { file: 'x.tscl', target: 'client' }).code
  const s = await importCode(server, 'motion-s')
  const c = await importCode(client, 'motion-c')
  document.body.innerHTML = s.render({}) // the server rendered the closed branch
  const island = document.querySelector('cl-island')!
  c.attach(island, {}, { open: true }) // the browser's state is open
  const a = island.querySelector('p.a')
  expect(a).not.toBe(null)
  ;(a as HTMLElement).click()
  await settle()
  expect(a!.textContent).toBe('A 1') // wired
  toggle(island) // and the next change is seen
  expect(island.querySelector('p.b')).not.toBe(null)
})

test("a running child island inside a leaving branch keeps its own markers (only the outer island's go)", async () => {
  const island = await mount(component("@transition ('fade') { @if (open) { <div class=\"box\"><cl-island c=\"inner\" data-cl-ready=\"\"><!--[b0:0--><p>inner</p><!--]--></cl-island></div> } }"))
  const inner = island.querySelector('cl-island[c="inner"]')!
  toggle(island)
  const walker = document.createTreeWalker(inner, NodeFilter.SHOW_COMMENT)
  const kept: string[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) kept.push((n as Comment).data)
  expect(kept).toEqual(['[b0:0', ']'])
})

// --- PR review (#641) ---

const comments = (root: Node) => {
  const out: string[] = []
  const w = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT)
  for (let n = w.nextNode(); n; n = w.nextNode()) out.push((n as Comment).data)
  return out
}

test("a child island at the branch's top keeps its own markers while it leaves", async () => {
  const island = await mount(component("@transition ('fade') { @if (open) { <cl-island c=\"inner\" data-cl-ready=\"\"><!--[b0:0--><p>inner</p><!--]--></cl-island> } }"))
  const inner = island.querySelector('cl-island[c="inner"]')!
  toggle(island)
  expect(comments(inner)).toEqual(['[b0:0', ']'])
})

test("content the outer island passed into a child's slot is the outer's: its markers go; the slot's own stay", async () => {
  const island = await mount(component("@transition ('fade') { @if (open) { <cl-island c=\"inner\" data-cl-ready=\"\"><div><!--[s--><span data-cl-e=\"9\"><!--[4-->x<!--]--></span><!--]s--></div></cl-island> } }"))
  const inner = island.querySelector('cl-island[c="inner"]')!
  const span = inner.querySelector('span')!
  toggle(island)
  expect(comments(inner)).toEqual(['[s', ']s'])
  expect(span.hasAttribute('data-cl-e')).toBe(false)
})

test('a leave hook that throws still removes the element, and out-in still inserts the next branch', async () => {
  ;(globalThis as Record<string, unknown>).__throwing = { mode: 'out-in', onLeave: () => { throw new Error('hook') } }
  const reported = vi.spyOn(console, 'error').mockImplementation(() => {})
  const island = await mount(component("@transition ('fade', globalThis.__throwing) { @if (open) { <p class=\"a\">A</p> } @else { <p class=\"b\">B</p> } }"))
  const a = island.querySelector('p.a')!
  toggle(island)
  await frame()
  await settle()
  await settle()
  expect(a.isConnected).toBe(false)
  expect(island.querySelector('p.b')).not.toBe(null)
  expect(reported).toHaveBeenCalledWith('[clarusjs] a @transition hook failed', expect.any(Error))
  reported.mockRestore()
})

// --- @for (motion phase 3) ---

const list = (opts = '') => `<script>
  let xs = state([1, 2, 3])
</script>
<div>
  <button type="button" class="add" (click)="xs = [...xs, Math.max(0, ...xs) + 1]">Add</button>
  <button type="button" class="drop" (click)="xs = xs.slice(1)">Drop</button>
  <button type="button" class="rev" (click)="xs = [...xs].reverse()">Reverse</button>
  <ul>
    @transition ('list'${opts ? `, ${opts}` : ''}) {
      @for (x of xs; track x) {
        <li [data-x]="x">{{ x }}</li>
      }
    }
  </ul>
</div>
`
const press = (island: Element, cls: string) => (island.querySelector(`button.${cls}`) as HTMLElement).click()
const rowsOf = (island: Element) => [...island.querySelectorAll('li')].map((li) => li.getAttribute('data-x') + (li.hasAttribute('inert') ? '(leaving)' : ''))
// Layout for FLIP: each row 20px tall, placed by its position among its siblings.
function stubLayout() {
  const proto = Element.prototype as unknown as { getBoundingClientRect: () => DOMRect }
  const real = proto.getBoundingClientRect
  proto.getBoundingClientRect = function (this: Element) {
    const i = this.parentElement ? [...this.parentElement.children].indexOf(this) : 0
    return { left: 0, top: i * 20, right: 100, bottom: i * 20 + 20, width: 100, height: 20, x: 0, y: i * 20, toJSON() {} } as DOMRect
  }
  return () => { proto.getBoundingClientRect = real }
}

test('#909: around @await, the pending branch leaves and the result enters once the promise settles; a new promise goes back to pending', async () => {
  let answer!: (v: string) => void
  ;(globalThis as { __load?: () => Promise<string> }).__load = () => new Promise((ok) => (answer = ok))
  const island = await mount(`<script>
  let n = state(0)
  let job = derived(() => (n, globalThis.__load()))
</script>
<div>
  <button type="button" class="toggle" (click)="n++">Again</button>
  @transition ('fade', { mode: 'out-in' }) { @await (job) { <p class="wait">…</p> } @then (v) { <p class="done">{{ v }}</p> } }
</div>
`)
  expect(island.querySelector('.wait')).not.toBeNull()
  answer('ok')
  await settle()
  const leaving = island.querySelector('.wait')!
  expect(leaving.classList.contains('fade-leave-active')).toBe(true)
  await frame()
  expect(island.querySelector('.wait')).toBeNull()
  const done = island.querySelector('.done')!
  expect(done.textContent).toBe('ok')
  expect(done.classList.contains('fade-enter-active')).toBe(true)
  await frame()
  toggle(island) // a new promise: back to pending, through the same transition
  await settle()
  await frame()
  expect(island.querySelector('.done')).toBeNull()
  expect(island.querySelector('.wait')).not.toBeNull()
})

test('@for: an added row enters with the list classes; a removed one leaves, inert, then goes', async () => {
  const island = await mount(list())
  press(island, 'add')
  const added = island.querySelector('li[data-x="4"]')!
  expect([...added.classList]).toEqual(['list-enter-from', 'list-enter-active'])
  await frame()
  await settle()
  expect([...added.classList]).toEqual([])
  const first = island.querySelector('li[data-x="1"]')!
  const leaving = animate(first)
  press(island, 'drop')
  expect(rowsOf(island)).toEqual(['1(leaving)', '2', '3', '4'])
  expect(first.classList.contains('list-leave-active')).toBe(true)
  leaving.finish()
  await frame()
  await settle()
  expect(rowsOf(island)).toEqual(['2', '3', '4'])
  // The list still works after: no duplicated rows, no stale markers.
  press(island, 'add')
  expect(rowsOf(island)).toEqual(['2', '3', '4', '5'])
})

test('#912 P7: clearing a list, @empty goes above the rows still leaving, so it doesn\'t jump up once they go', async () => {
  const island = await mount(list().replace('<button type="button" class="drop"', '<button type="button" class="clear" (click)="xs = []">Clear</button>\n  <button type="button" class="drop"').replace('<li [data-x]="x">{{ x }}</li>\n      }', '<li [data-x]="x">{{ x }}</li>\n      } @empty { <li class="none">None</li> }'))
  const rows = [...island.querySelectorAll('li')].map((li) => animate(li))
  press(island, 'clear')
  const order = () => [...island.querySelectorAll('li')].map((li) => li.className === 'none' ? 'none' : li.getAttribute('data-x') + (li.hasAttribute('inert') ? '(leaving)' : ''))
  expect(order()).toEqual(['none', '1(leaving)', '2(leaving)', '3(leaving)'])
  for (const r of rows) r.finish()
  await frame()
  await settle()
  expect(order()).toEqual(['none'])
  press(island, 'add')
  expect(order()).toEqual(['1'])
})

test('@for: rows that move slide into place (-move while their animations run)', async () => {
  const restore = stubLayout()
  try {
    const island = await mount(list())
    press(island, 'rev')
    const moved = [...island.querySelectorAll('li')]
    expect(rowsOf(island)).toEqual(['3', '2', '1'])
    // 3 and 1 moved (2 stayed in the middle): they get the move class, their inverse transform already cleared.
    expect(moved.filter((li) => li.classList.contains('list-move')).map((li) => li.getAttribute('data-x'))).toEqual(['3', '1'])
    expect(moved.map((li) => (li as HTMLElement).style.transform)).toEqual(['', '', ''])
    await frame()
    await settle()
    expect(moved.some((li) => li.classList.contains('list-move'))).toBe(false)
  } finally {
    restore()
  }
})

// #1224: a row the app makes inert is still a row, not one leaving: it slides into place with the others.
test('#1224: @for: a row with [inert] set by the app still slides into place', async () => {
  const restore = stubLayout()
  try {
    const island = await mount(list())
    island.querySelector('li[data-x="3"]')!.setAttribute('inert', '') // as an [inert] binding on the row would
    press(island, 'rev')
    const moved = [...island.querySelectorAll('li')]
    expect(moved.filter((li) => li.classList.contains('list-move')).map((li) => li.getAttribute('data-x'))).toEqual(['3', '1'])
    expect(moved.map((li) => (li as HTMLElement).style.position)).toEqual(['', '', ''])
  } finally {
    restore()
  }
})

test('@for: no sliding under reduced motion; appear makes the server rows enter on attach', async () => {
  const restore = stubLayout()
  try {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const island = await mount(list())
    press(island, 'rev')
    expect([...island.querySelectorAll('li.list-move')]).toHaveLength(0)
  } finally {
    restore()
  }
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const shown = await mount(list('{ appear: true }'))
  expect([...shown.querySelectorAll('li')].every((li) => li.classList.contains('list-enter-from'))).toBe(true)
  const plain = await mount(list())
  expect([...plain.querySelectorAll('li')].some((li) => li.classList.length > 0)).toBe(false)
})

test('in-out: at the change, the old branch loses its text and stops entering, though it leaves only later', async () => {
  const island = await mount(component("@transition ('fade', { mode: 'in-out' }) { @if (open) { <p class=\"a\">A</p> } @else { <p class=\"b\">B</p> } }"))
  toggle(island) // B enters, A waits
  const b = island.querySelector('p.b')!
  animate(b)
  expect(b.classList.contains('fade-enter-active')).toBe(true)
  toggle(island) // back to A while B is still entering: B is the old branch now
  expect(b.classList.contains('fade-enter-active')).toBe(false) // its enter cancelled at once, not when its leave starts
})

test('a finished transition leaves no timer behind, and the loader is asked once per change', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  const asked: ParentNode[] = []
  ;(globalThis as Record<string, unknown>).__clAttach = (root: ParentNode) => asked.push(root)
  try {
    const island = await mount(component("@transition ('fade') { @if (open) { <p class=\"a\">A</p><p class=\"a2\">A2</p> } @else { <p class=\"b\">B</p> } }"))
    const before = asked.length
    toggle(island)
    await fakeFrame()
    await after(0)
    expect(island.querySelector('p.a')).toBe(null)
    expect(vi.getTimerCount()).toBe(0)
    expect(asked.length - before).toBe(1) // one clean-up for both leaving elements (B's insert has no island: no scan, #843)
  } finally {
    delete (globalThis as Record<string, unknown>).__clAttach
  }
})

test('#912: a list update reads the running animations once for all its rows, not once per row', async () => {
  const restore = stubLayout()
  try {
    const island = await mount(`<script>
  let xs = state(Array.from({ length: 20 }, (_, i) => i))
</script>
<div>
  <button type="button" class="rev" (click)="xs = [...xs].reverse()">Reverse</button>
  <button type="button" class="clear" (click)="xs = []">Clear</button>
  <ul>@transition ('list') { @for (x of xs; track x) { <li>{{ x }}</li> } }</ul>
</div>`)
    const rows = [...island.querySelectorAll('li')]
    animate(rows[0]!) // row 0 still animates after the frame
    press(island, 'rev')
    await frame()
    await settle()
    expect(calls).toEqual({ document: 1, element: 0 })
    expect(rows.some((li) => li.classList.contains('list-move'))).toBe(true) // row 0's animation still runs
    running.get(rows[0]!)![0]!.finish()
    await settle()
    expect(rows.some((li) => li.classList.contains('list-move'))).toBe(false)
    press(island, 'clear')
    await frame()
    await settle()
    expect(calls).toEqual({ document: 2, element: 0 })
    expect(island.querySelectorAll('li')).toHaveLength(0)
  } finally {
    restore()
  }
})

test('#911: FLIP reads every row before writing any transform (a read after a write forces a layout per row)', async () => {
  const restore = stubLayout()
  const proto = Element.prototype as unknown as { getBoundingClientRect: () => DOMRect }
  const stub = proto.getBoundingClientRect
  let forced = 0
  // A read while some row already has an inverse transform written would lay the page out again.
  proto.getBoundingClientRect = function (this: Element) {
    if ([...document.querySelectorAll('li')].some((li) => (li as HTMLElement).style.transform)) forced++
    return stub.call(this)
  }
  try {
    const island = await mount(`<script>
  let xs = state(Array.from({ length: 20 }, (_, i) => i))
</script>
<div>
  <button type="button" class="rev" (click)="xs = [...xs].reverse()">Reverse</button>
  <ul>@transition ('list') { @for (x of xs; track x) { <li>{{ x }}</li> } }</ul>
</div>`)
    press(island, 'rev')
    expect(island.querySelectorAll('li.list-move')).toHaveLength(20)
    expect(forced).toBe(0)
  } finally {
    proto.getBoundingClientRect = stub
    restore()
  }
})

test('#911: removing many rows walks each row once, not back over the whole list per row', async () => {
  const many = (n: number) => mount(`<script>
  let xs = state(Array.from({ length: ${n} }, (_, i) => i))
</script>
<div>
  <button type="button" class="half" (click)="xs = xs.filter((x) => x % 2)">Half</button>
  <ul>@transition ('list') { @for (x of xs; track x) { <li>{{ x }}</li> } }</ul>
</div>`)
  const desc = Object.getOwnPropertyDescriptor(Node.prototype, 'previousSibling')!
  let reads = 0
  Object.defineProperty(Node.prototype, 'previousSibling', { ...desc, get() { reads++; return desc.get!.call(this) } })
  const cost = async (n: number) => {
    const island = await many(n)
    reads = 0
    press(island, 'half')
    return reads
  }
  try {
    const small = await cost(100)
    const big = await cost(400)
    // Linear: 4x the rows, about 4x the walking (quadratic would be about 16x).
    expect(big / small).toBeLessThan(6)
  } finally {
    Object.defineProperty(Node.prototype, 'previousSibling', desc)
  }
})

const keyed = `<script>
  let xs = state(Array.from({ length: 10 }, (_, i) => i))
</script>
<div>
  <button type="button" class="cut" (click)="xs = xs.filter((x) => x < 2 || x > 5)">Cut</button>
  <button type="button" class="drop" (click)="xs = xs.slice(1)">Drop</button>
  <button type="button" class="back" (click)="xs = [0, ...xs]">Back</button>
  <ul>@transition ('list') { @for (x of xs; track x) { <li [data-x]="x">{{ x }}</li> } }</ul>
</div>`

test('#912 P4: a key that comes back while its row is leaving shows once (the leaving copy goes)', async () => {
  const island = await mount(keyed)
  const first = island.querySelector('li[data-x="0"]')!
  animate(first) // still leaving when the key comes back
  press(island, 'drop')
  expect(rowsOf(island)[0]).toBe('0(leaving)')
  press(island, 'back')
  expect(rowsOf(island).filter((x) => x.startsWith('0'))).toEqual(['0'])
  expect(first.isConnected).toBe(false)
  // A key that left and is gone for good is not held on to: dropping and bringing back again still works.
  press(island, 'drop')
  await frame()
  await settle()
  press(island, 'back')
  expect(rowsOf(island).slice(0, 2)).toEqual(['0', '1'])
})

test('#912 P3: rows removed together each leave from their own place (pinned there), not collapsed onto one spot', async () => {
  const island = await mount(keyed)
  const rows = [...island.querySelectorAll('li')] as HTMLElement[]
  rows.forEach((li, i) => Object.defineProperty(li, 'offsetTop', { configurable: true, get: () => i * 20 }))
  for (const li of rows.slice(2, 6)) animate(li) // still leaving after the update
  press(island, 'cut')
  await frame()
  const leaving = rows.slice(2, 6)
  expect(leaving.map((li) => li.hasAttribute('inert'))).toEqual([true, true, true, true])
  expect(leaving.map((li) => [li.style.position, li.style.top])).toEqual([['absolute', '40px'], ['absolute', '60px'], ['absolute', '80px'], ['absolute', '100px']])
  expect(rows[6]!.style.position).toBe('') // staying rows stay in the flow
})

test('#1017 review: a pinned leaving row keeps its own width, not its on-screen one (a scaled list doubles that)', async () => {
  const island = await mount(keyed)
  const rows = [...island.querySelectorAll('li')] as HTMLElement[]
  // In a list under transform: scale(2): 100px wide, 200px on screen.
  for (const li of rows) {
    Object.defineProperty(li, 'offsetWidth', { configurable: true, get: () => 100 })
    li.getBoundingClientRect = () => new DOMRect(0, 0, 200, 40)
  }
  animate(rows[2]!)
  press(island, 'cut')
  await frame()
  expect(rows[2]!.style.width).toBe('100px')
})

// #1559 review: out-in wires the new branch later, after the old one has left; its bindings still update after the
// @transition's own effect, so a handler clearing what the branch reads before closing it removes it without running
// them with the cleared state.
test.each([['cur = undefined; open = false'], ['open = false; cur = undefined']])('#1559: out-in, (click)="%s" removes the late-wired branch, no error', async (writes) => {
  const island = await mount(`<script>
  let open = state(false)
  let cur = state({ spam: true })
</script>
<div>
  <button type="button" class="toggle" (click)="open = !open">Toggle</button>
  <button type="button" class="close" (click)="${writes}">Close</button>
  @transition ('fade', { mode: 'out-in' }) { @if (open) { <p class="a">{{ cur.spam ? 'spam' : 'ok' }}</p> } @else { <p class="b">B</p> } }
</div>
`)
  toggle(island)
  await frame()
  await settle()
  await frame()
  expect(island.querySelector('p.a')?.textContent).toBe('spam')
  const errors: unknown[] = []
  const spy = vi.spyOn(console, 'error').mockImplementation((x) => { errors.push(x) })
  const onError = (e: ErrorEvent) => { errors.push(e.error); e.preventDefault() }
  addEventListener('error', onError)
  ;(island.querySelector('button.close') as HTMLElement).click()
  await frame()
  removeEventListener('error', onError)
  spy.mockRestore()
  expect(errors).toEqual([])
})

// #911·4: a row's own inline transform and transition-duration survive its move: the inverse translate goes before
// its transform, and both come back as the move plays
test('#911·4: @for: a moved row keeps its own inline transform and transition-duration', async () => {
  const restore = stubLayout()
  try {
    const island = await mount(list())
    for (const li of island.querySelectorAll<HTMLElement>('li')) li.style.cssText = 'transform: rotate(2deg); transition-duration: 1s'
    press(island, 'rev')
    const moved = [...island.querySelectorAll<HTMLElement>('li')].filter((li) => li.classList.contains('list-move'))
    expect(moved.map((li) => [li.style.transform, li.style.transitionDuration])).toEqual([['rotate(2deg)', '1s'], ['rotate(2deg)', '1s']])
  } finally {
    restore()
  }
})

// #912 P5: a stagger by $index delays a row appended to a long list by the whole list; --cl-enter is the row's place
// among the rows entering in this update (0, 1, 2…), for calc(var(--cl-enter) * 30ms)
test('#912 P5: @for: entering rows get --cl-enter, their index among the rows entering in this update', async () => {
  const island = await mount(list().replace('<button type="button" class="drop"', '<button type="button" class="two" (click)="xs = [...xs, 10, 11]">Two</button><button type="button" class="drop"'))
  press(island, 'two')
  const at = (x: number) => (island.querySelector(`li[data-x="${x}"]`) as HTMLElement).style.getPropertyValue('--cl-enter')
  expect([at(10), at(11)]).toEqual(['0', '1'])
  press(island, 'add')
  expect(at(12)).toBe('0') // a new update counts from 0
})

// #1711 review: transform: none is no transform to keep: `translate(…) none` isn't a transform, and the row would jump
test('#1711 review: @for: a moved row with transform: none gets a plain inverse translate, and none back', async () => {
  const restore = stubLayout()
  try {
    const island = await mount(list())
    for (const li of island.querySelectorAll<HTMLElement>('li')) li.style.transform = 'none'
    // the inverses are in place while the move's layout is read
    const seen: string[] = []
    Object.defineProperty(document.body, 'offsetHeight', { configurable: true, get: () => (seen.push(...[...island.querySelectorAll<HTMLElement>('li.list-move, li')].map((li) => li.style.transform)), 0) })
    press(island, 'rev')
    delete (document.body as { offsetHeight?: number }).offsetHeight
    expect(seen.some((t) => t.startsWith('translate('))).toBe(true)
    expect(seen.some((t) => / none/.test(t))).toBe(false)
    const moved = [...island.querySelectorAll<HTMLElement>('li')].filter((li) => li.classList.contains('list-move'))
    expect(moved.map((li) => li.style.transform)).toEqual(['none', 'none'])
  } finally {
    restore()
  }
})

test('#912 P6: inside an element with data-cl-still, rows come and go at once (a virtual list recycling rows); without it they animate again', async () => {
  const island = await mount(list())
  const ul = island.querySelector('ul')!
  ul.setAttribute('data-cl-still', '')
  animate(island.querySelector('li[data-x="1"]')!)
  press(island, 'drop')
  expect(rowsOf(island)).toEqual(['2', '3'])
  press(island, 'add')
  expect([...island.querySelector('li[data-x="4"]')!.classList]).toEqual([])
  ul.removeAttribute('data-cl-still')
  press(island, 'add')
  expect([...island.querySelector('li[data-x="5"]')!.classList]).toEqual(['list-enter-from', 'list-enter-active'])
})

test('#912 P6 review: a row still entering that a virtual list recycles has its enter cancelled (onEnterCancelled), not finished on a detached element', async () => {
  const seen: string[] = []
  ;(globalThis as Record<string, unknown>).__still = { onEnterCancelled: () => seen.push('cancelled'), onAfterEnter: () => seen.push('after') }
  const island = await mount(list('globalThis.__still'))
  const ul = island.querySelector('ul')!
  press(island, 'add') // a real insertion: 4 enters
  const li = island.querySelector('li[data-x="4"]')!
  animate(li)
  ul.setAttribute('data-cl-still', '')
  for (let i = 0; i < 4; i++) press(island, 'drop') // recycled while it's still entering
  expect(li.isConnected).toBe(false)
  await frame()
  await frame()
  expect(seen).toEqual(['cancelled'])
})

test('#912 P6 review: an onEnterCancelled that throws is reported, and the recycled row still goes', async () => {
  const errors: unknown[] = []
  const error = console.error
  console.error = (...a: unknown[]) => errors.push(a)
  try {
    ;(globalThis as Record<string, unknown>).__throws = { onEnterCancelled: () => { throw new Error('hook') } }
    const island = await mount(list('globalThis.__throws'))
    press(island, 'add')
    const li = island.querySelector('li[data-x="4"]')!
    animate(li)
    island.querySelector('ul')!.setAttribute('data-cl-still', '')
    for (let i = 0; i < 4; i++) press(island, 'drop')
    expect(li.isConnected).toBe(false)
    expect(rowsOf(island)).toEqual([])
    expect(errors).toHaveLength(1)
  } finally { console.error = error }
})

test('#1933: an onEnter hook that throws is reported, and the enter still ends: classes off, onAfterEnter run', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const calls: string[] = []
  for (const arity of [1, 2]) {
    calls.length = 0
    ;(globalThis as Record<string, unknown>).__throws = {
      onEnter: arity === 1 ? (_el: Element) => { throw new Error('hook broke') } : (_el: Element, _done: () => void) => { throw new Error('hook broke') },
      onAfterEnter: () => calls.push('after'),
    }
    const island = await mount(component("@transition ('fade', globalThis.__throws) { @if (open) { <p class=\"panel\">A</p> } }", false))
    toggle(island)
    await frame()
    await settle()
    const panel = island.querySelector('.panel')!
    expect([panel.className, calls]).toEqual(['panel', ['after']])
  }
  expect(errors).toHaveBeenCalled()
  errors.mockRestore()
})

test('#1934: frames that never come (a hidden tab) still end a leave within the cap', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }) // not queueMicrotask: the frame wait resets on it
  const island = await mount(fade())
  toggle(island)
  await fakeFrame()
  expect(island.querySelector('.panel')).not.toBeNull()
  toggle(island) // leaves; from here on no frame runs
  await after(0)
  expect(frames.length).toBeGreaterThan(0) // it waits for a frame that never runs
  expect(island.querySelector('.panel')).not.toBeNull()
  await after(5000)
  expect(island.querySelector('.panel')).toBeNull()
})

test('#1934: a row\'s --cl-enter stagger index is removed once it has entered', async () => {
  const island = await mount(`<script>let items = state([])</script>
<div><button type="button" class="toggle" (click)="items = [1, 2]">add</button><ul>@transition ('fade') { @for (i of items; track i) { <li>{{ i }}</li> } }</ul></div>`)
  toggle(island)
  await Promise.resolve()
  const li = island.querySelector('li') as HTMLElement
  expect(li.style.getPropertyValue('--cl-enter')).toBe('0')
  await frame()
  await settle()
  expect(li.style.getPropertyValue('--cl-enter')).toBe('')
})

test('#1934: in-out: a copy removed before its turn to leave (its branch came back) runs no leave hooks', async () => {
  const detached: Element[] = []
  ;(globalThis as Record<string, unknown>).__io = { mode: 'in-out', onBeforeLeave: (el: Element) => { if (!el.isConnected) detached.push(el) } }
  const island = await mount(component("@transition ('fade', globalThis.__io) { @if (open) { <p class=\"a\">A</p> } @else { <p class=\"b\">B</p> } }"))
  toggle(island) // B enters; A waits to leave
  const b = island.querySelector('p.b')!
  const entering = animate(b)
  await frame()
  toggle(island) // A again: its waiting copy goes at once
  entering.finish()
  await settle()
  await frame()
  await settle()
  expect(detached).toEqual([])
})

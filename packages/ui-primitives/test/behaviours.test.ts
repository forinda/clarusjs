// @vitest-environment happy-dom
// The behaviours, each an (element, options) → dispose function for [use]. Cases from Radix's and Base UI's own tests:
// RTL, disabled items skipped, no loop, typeahead cycling on a repeated key, nested layers, cancelling.
import { afterEach, expect, test } from 'vitest'
import { dismiss, enter, exit, focusReturn, position, rovingFocus, typeahead } from '../src/index.ts'

afterEach(() => { document.body.innerHTML = '' })
const html = (s: string) => { document.body.innerHTML = s; return document.body.firstElementChild as HTMLElement }
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const focused = () => (document.activeElement as HTMLElement)?.textContent

test('rovingFocus: one tab stop; arrows move (orientation), Home/End jump, disabled skipped, loop or not', () => {
  const bar = html('<div><button>a</button><button disabled>b</button><button aria-disabled="true">c</button><button>d</button><button>e</button></div>')
  const stop = rovingFocus(bar, { orientation: 'horizontal' })
  const buttons = [...bar.querySelectorAll('button')]
  expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1, -1, -1, -1])
  buttons[0]!.focus()
  key(document.activeElement!, 'ArrowRight')
  expect(focused()).toBe('d') // b and c are disabled
  expect(buttons.map((b) => b.tabIndex)).toEqual([-1, -1, -1, 0, -1])
  key(document.activeElement!, 'ArrowDown') // not this orientation
  expect(focused()).toBe('d')
  key(document.activeElement!, 'End')
  expect(focused()).toBe('e')
  key(document.activeElement!, 'ArrowRight') // loops
  expect(focused()).toBe('a')
  key(document.activeElement!, 'ArrowLeft')
  expect(focused()).toBe('e')
  stop()
  key(document.activeElement!, 'ArrowRight')
  expect(focused()).toBe('e') // disposed: no more
})

test('#1259: rovingFocus with focusableWhenDisabled moves onto aria-disabled items, never [disabled] ones', () => {
  const bar = html('<div><button>a</button><button disabled>b</button><button aria-disabled="true">c</button><button>d</button></div>')
  const stop = rovingFocus(bar, { focusableWhenDisabled: true })
  bar.querySelector('button')!.focus()
  key(document.activeElement!, 'ArrowRight')
  expect(focused()).toBe('c')
  key(document.activeElement!, 'End')
  expect(focused()).toBe('d')
  stop()
})

test('#1259: a group whose items are all disabled keeps one Tab stop: the first item', () => {
  for (const options of [{}, { focusableWhenDisabled: true }]) {
    const bar = html('<div><button aria-disabled="true">a</button><button aria-disabled="true">b</button></div>')
    const stop = rovingFocus(bar, options)
    expect([...bar.querySelectorAll('button')].map((b) => b.tabIndex)).toEqual([0, -1])
    stop()
  }
})

test('#844: rovingFocus settles again when a @for adds or removes items: one tab stop, the current item kept', async () => {
  const list = html('<div role="listbox"><div role="option">a</div><div role="option" aria-selected="true">b</div><div role="option">c</div></div>')
  const stop = rovingFocus(list, { orientation: 'vertical' })
  const stops = () => [...list.querySelectorAll<HTMLElement>('[role="option"]')].filter((o) => o.tabIndex === 0).map((o) => o.textContent)
  expect(stops()).toEqual(['b'])
  // the current item removed: the first enabled one takes the tab stop, so Tab still reaches the list
  list.children[1]!.remove()
  await Promise.resolve()
  expect(stops()).toEqual(['a'])
  // items added (buttons have tabindex 0 of their own): still one tab stop, the current one
  list.insertAdjacentHTML('beforeend', '<button role="option">d</button><button role="option">e</button>')
  await Promise.resolve()
  expect(stops()).toEqual(['a'])
  // stopped: no more settling
  stop()
  list.insertAdjacentHTML('beforeend', '<button role="option">f</button>')
  await Promise.resolve()
  expect(stops()).toEqual(['a', 'f'])
})

test('#1261: rovingFocus activeDescendant keeps focus on the list and moves aria-activedescendant and data-highlighted', () => {
  const list = html('<ul role="listbox" tabindex="0"><li role="option">Apple</li><li role="option" aria-disabled="true">Banana</li><li role="option" id="c">Cherry</li></ul>')
  const stop = rovingFocus(list, { orientation: 'vertical', activeDescendant: true })
  const [a, b, c] = [...list.querySelectorAll('li')]
  list.focus()
  expect(list.hasAttribute('aria-activedescendant')).toBe(false)
  expect(a!.hasAttribute('tabindex')).toBe(false) // no tabindex changes
  key(list, 'ArrowDown')
  expect(document.activeElement).toBe(list)
  expect(a!.id).not.toBe('')
  expect(list.getAttribute('aria-activedescendant')).toBe(a!.id)
  expect(a!.hasAttribute('data-highlighted')).toBe(true)
  key(list, 'ArrowDown') // Banana is disabled
  expect(list.getAttribute('aria-activedescendant')).toBe('c')
  expect(a!.hasAttribute('data-highlighted')).toBe(false)
  expect(c!.hasAttribute('data-highlighted')).toBe(true)
  key(list, 'Home')
  expect(list.getAttribute('aria-activedescendant')).toBe(a!.id)
  void b
  stop()
  key(list, 'End')
  expect(list.getAttribute('aria-activedescendant')).toBe(a!.id)
})

test('#1261: activeDescendant on an input reads the items of the list it controls (aria-controls); typeahead searches from current', () => {
  document.body.innerHTML = '<input aria-controls="opts"><ul id="opts" role="listbox"><li role="option">Bat</li><li role="option">Bee</li><li role="option">Cat</li></ul>'
  const input = document.querySelector('input')!
  const opts = document.getElementById('opts')!
  const moved: string[] = []
  rovingFocus(input, { orientation: 'vertical', activeDescendant: true, onMove: (item) => moved.push(item.textContent!) })
  key(input, 'ArrowUp') // from no highlight, up goes to the last
  expect(moved).toEqual(['Cat'])
  expect(input.getAttribute('aria-activedescendant')).toBe(opts.lastElementChild!.id)
  const highlight = (item: HTMLElement) => { for (const o of opts.children) o.toggleAttribute('data-highlighted', o === item); input.setAttribute('aria-activedescendant', item.id ||= 'x' + item.textContent) }
  typeahead(opts, { onMatch: highlight, current: () => opts.querySelector('[data-highlighted]') })
  key(opts.firstElementChild!, 'b')
  expect(opts.querySelector('[data-highlighted]')!.textContent).toBe('Bat')
  key(opts.firstElementChild!, 'b') // repeated: cycles on from the highlighted one
  expect(opts.querySelector('[data-highlighted]')!.textContent).toBe('Bee')
})

test('rovingFocus: no loop stops at the ends; RTL flips left and right; a vertical list uses up and down', () => {
  const list = html('<div dir="rtl"><button>a</button><button>b</button></div>')
  rovingFocus(list, { loop: false })
  list.querySelector('button')!.focus()
  key(document.activeElement!, 'ArrowLeft') // RTL: left is next
  expect(focused()).toBe('b')
  key(document.activeElement!, 'ArrowLeft')
  expect(focused()).toBe('b') // no loop
  const menu = html('<div><a href="#">x</a><a href="#">y</a></div>')
  rovingFocus(menu, { items: 'a', orientation: 'vertical' })
  menu.querySelector('a')!.focus()
  key(document.activeElement!, 'ArrowDown')
  expect(focused()).toBe('y')
})

test('rovingFocus: the item focused or marked current becomes the tab stop', () => {
  const tabs = html('<div><button>a</button><button aria-selected="true">b</button><button>c</button></div>')
  rovingFocus(tabs)
  expect([...tabs.querySelectorAll('button')].map((b) => b.tabIndex)).toEqual([-1, 0, -1])
  ;(tabs.querySelectorAll('button')[2] as HTMLElement).focus()
  expect([...tabs.querySelectorAll('button')].map((b) => b.tabIndex)).toEqual([-1, -1, 0])
})

test('typeahead: typing jumps to the next match; the same key again cycles; a pause starts over', async () => {
  const list = html('<ul><li tabindex="-1">Apple</li><li tabindex="-1">Banana</li><li tabindex="-1">Blueberry</li><li tabindex="-1">Cherry</li></ul>')
  typeahead(list, { items: 'li', timeout: 50 })
  ;(list.firstElementChild as HTMLElement).focus()
  key(document.activeElement!, 'b')
  expect(focused()).toBe('Banana')
  key(document.activeElement!, 'b') // repeated: cycles among b's
  expect(focused()).toBe('Blueberry')
  key(document.activeElement!, 'b')
  expect(focused()).toBe('Banana')
  await new Promise((r) => setTimeout(r, 80))
  key(document.activeElement!, 'c')
  key(document.activeElement!, 'h')
  expect(focused()).toBe('Cherry')
  key(document.activeElement!, 'ArrowDown') // not a character: ignored
  expect(focused()).toBe('Cherry')
})

test('dismiss: Escape and a press outside close it, with the reason; only the topmost layer closes', () => {
  document.body.innerHTML = '<div id="outer"><button id="inner-trigger">t</button><div id="inner">in</div></div><p id="out">x</p>'
  const calls: string[] = []
  const stopOuter = dismiss(document.getElementById('outer')!, { onDismiss: (reason) => calls.push('outer ' + reason) })
  const stopInner = dismiss(document.getElementById('inner')!, { onDismiss: (reason) => calls.push('inner ' + reason) })
  key(document.body, 'Escape')
  expect(calls).toEqual(['inner escape-key']) // the topmost only
  document.getElementById('inner')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  expect(calls).toEqual(['inner escape-key']) // inside: nothing
  document.getElementById('inner-trigger')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  expect(calls).toEqual(['inner escape-key', 'inner outside-press']) // outside inner, inside outer: only inner
  stopInner()
  key(document.body, 'Escape')
  expect(calls.at(-1)).toBe('outer escape-key')
  stopOuter()
})

test('dismiss: a cl:dismiss listener can cancel it; excluded elements (its trigger) don\'t count as outside', () => {
  document.body.innerHTML = '<button id="trigger">t</button><div id="pop">p</div>'
  const pop = document.getElementById('pop')!
  const calls: string[] = []
  dismiss(pop, { onDismiss: (r) => calls.push(r), exclude: () => [document.getElementById('trigger')] })
  document.getElementById('trigger')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  expect(calls).toEqual([])
  pop.addEventListener('cl:dismiss', (e) => e.preventDefault(), { once: true })
  key(document.body, 'Escape')
  expect(calls).toEqual([]) // cancelled
  key(document.body, 'Escape')
  expect(calls).toEqual(['escape-key'])
})

test('#1240 dismiss focusOutside: Tab out closes a non-modal layer; into a later layer, its trigger or itself doesn\'t', () => {
  document.body.innerHTML = '<button id="trigger">t</button><div id="pop"><button id="a">a</button><div id="sub"><button id="b">b</button></div></div><button id="out">o</button><button id="keep">k</button>'
  const $ = (id: string) => document.getElementById(id)!
  const calls: string[] = []
  const stop = dismiss($('pop'), { onDismiss: (r) => calls.push(r), exclude: () => [$('trigger')], focusOutside: true })
  const stopSub = dismiss($('sub'), { onDismiss: () => calls.push('sub') })
  for (const id of ['a', 'b', 'trigger']) $(id).focus()
  expect(calls).toEqual([]) // inside, a later layer, the trigger
  $('pop').addEventListener('cl:dismiss', (e) => { expect((e as CustomEvent).detail.reason).toBe('focus-outside'); e.preventDefault() }, { once: true })
  $('out').focus()
  expect(calls).toEqual([]) // cancelled
  $('a').focus(); $('out').focus()
  expect(calls).toEqual(['focus-outside'])
  stopSub(); stop()
  // A function decides per element; without the option, focus going anywhere closes nothing
  calls.length = 0
  const stop2 = dismiss($('pop'), { onDismiss: (r) => calls.push(r), focusOutside: (next) => next !== $('keep') })
  $('keep').focus()
  expect(calls).toEqual([])
  $('out').focus()
  expect(calls).toEqual(['focus-outside'])
  stop2()
  const stop3 = dismiss($('pop'), { onDismiss: (r) => calls.push(r) })
  $('a').focus(); $('keep').focus()
  expect(calls).toEqual(['focus-outside'])
  stop3()
  // A press on something outside that takes focus: one onDismiss (the press), not a second for the focus it moves
  calls.length = 0
  const stop4 = dismiss($('pop'), { onDismiss: (r) => calls.push(r), focusOutside: true })
  $('a').focus()
  $('out').firstChild!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  $('out').focus()
  expect(calls).toEqual(['outside-press'])
  $('a').focus(); $('keep').focus() // a later Tab still counts
  expect(calls).toEqual(['outside-press', 'focus-outside'])
  stop4()
})

test('enter / exit: data-starting-style for a frame, data-state="open"; then data-ending-style until animations finish', async () => {
  const el = html('<div></div>')
  enter(el)
  expect(el.getAttribute('data-state')).toBe('open')
  expect(el.hasAttribute('data-starting-style')).toBe(true)
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  expect(el.hasAttribute('data-starting-style')).toBe(false)
  const done = exit(el)
  expect(el.getAttribute('data-state')).toBe('closed')
  expect(el.hasAttribute('data-ending-style')).toBe(true)
  await done
})

test('#910·7 (0.38): enter / exit say the state only as data-state: the data-open and data-closed aliases are gone', async () => {
  const el = html('<div data-open data-closed></div>')
  enter(el)
  expect([el.getAttribute('data-state'), el.hasAttribute('data-open'), el.hasAttribute('data-closed')]).toEqual(['open', true, true]) // an author's own stay
  const fresh = html('<div></div>')
  enter(fresh)
  expect(fresh.hasAttribute('data-open')).toBe(false)
  const done = exit(fresh)
  expect(fresh.hasAttribute('data-closed')).toBe(false)
  expect(fresh.getAttribute('data-state')).toBe('closed')
  await done
  expect(fresh.hasAttribute('data-ending-style')).toBe(false)
})

/** Stub getAnimations: `running` lists each element's animations (with their end time; Infinity never ends). */
function animations(running: Map<Element, { endTime: number; finished: Promise<unknown>; playState?: string; currentTime?: number }[]>) {
  const proto = Element.prototype as unknown as { getAnimations?: (o?: { subtree?: boolean }) => unknown[] }
  const real = proto.getAnimations
  proto.getAnimations = function (this: Element, o?: { subtree?: boolean }) {
    const els = o?.subtree ? [this, ...this.querySelectorAll('*')] : [this]
    return els.flatMap((e) => (running.get(e) ?? []).map((a) => ({ finished: a.finished, playState: a.playState ?? 'running', currentTime: a.currentTime ?? 0, playbackRate: 1, effect: { getComputedTiming: () => ({ endTime: a.endTime }) } })))
  }
  return () => { proto.getAnimations = real }
}
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

test('#910: exit waits for its children, not for an infinite animation, and resolves false when enter() came meanwhile', async () => {
  const el = html('<div><span class="fade"></span><span class="spin"></span></div>')
  let end!: () => void
  const fade = new Promise<void>((r) => (end = r))
  const restore = animations(new Map([[el.firstElementChild!, [{ endTime: 300, finished: fade }]], [el.lastElementChild!, [{ endTime: Infinity, finished: new Promise(() => {}) }]]]))
  try {
    let done = false
    const closing = exit(el).then((v) => { done = true; return v })
    await frames()
    expect(done).toBe(false) // the child's fade still runs
    end()
    expect(await closing).toBe(true) // the spinner doesn't hold it
    expect(el.hasAttribute('data-ending-style')).toBe(false)
    // Closed, then opened again before the close ends: the caller must not hide it.
    let end2!: () => void
    const restore2 = animations(new Map([[el.firstElementChild!, [{ endTime: 300, finished: new Promise<void>((r) => (end2 = r)) }]]]))
    try {
      const again = exit(el)
      void enter(el)
      end2()
      expect(await again).toBe(false)
      expect(el.getAttribute('data-state')).toBe('open')
    } finally { restore2() }
  } finally { restore() }
})

test('exit: a paused animation, or one paused after the wait began, doesn\'t hold the close forever', async () => {
  const el = html('<div><span class="a"></span><span class="b"></span></div>')
  const never = () => new Promise<void>(() => {})
  // a: paused already (skipped); b: "running" 40 ms from its end but never finishing (paused after the snapshot).
  const restore = animations(new Map([[el.firstElementChild!, [{ endTime: 300, playState: 'paused', finished: never() }]], [el.lastElementChild!, [{ endTime: 300, currentTime: 260, finished: never() }]]]))
  try {
    const started = performance.now()
    expect(await exit(el)).toBe(true)
    expect(performance.now() - started).toBeLessThan(1000) // capped near its remaining 40 ms
    expect(el.hasAttribute('data-ending-style')).toBe(false)
  } finally { restore() }
})

test('focusReturn: focus goes back to what had it when the element goes', () => {
  document.body.innerHTML = '<button id="t">t</button><div id="d"><input id="i"></div>'
  const trigger = document.getElementById('t') as HTMLElement
  trigger.focus()
  const back = focusReturn(document.getElementById('d')!)
  ;(document.getElementById('i') as HTMLElement).focus()
  back()
  expect(document.activeElement).toBe(trigger)
})

test('position: below its anchor by default, flipped above when there is no room; sets data-side and the CSS variables', () => {
  document.body.innerHTML = '<button id="a">a</button><div id="f">f</div>'
  const anchor = document.getElementById('a')!
  const floating = document.getElementById('f')!
  const rect = (x: number, y: number, w: number, h: number) => () => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON() {} }) as DOMRect
  Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true })
  Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
  anchor.getBoundingClientRect = rect(100, 100, 80, 20)
  floating.getBoundingClientRect = rect(0, 0, 120, 200)
  const stop = position(floating, anchor, { offset: 4 })
  expect(floating.style.top).toBe('124px')
  expect(floating.style.left).toBe('80px') // centered on the anchor
  expect(floating.dataset.side).toBe('bottom')
  expect(floating.style.getPropertyValue('--anchor-width')).toBe('80px')
  expect(floating.style.getPropertyValue('--available-height')).toBe('476px') // 600 − 120 − 4
  stop()
  anchor.getBoundingClientRect = rect(100, 500, 80, 20) // near the bottom: no room below
  position(floating, anchor, { offset: 4 })
  expect(floating.dataset.side).toBe('top')
  expect(floating.style.top).toBe('296px')
})

test('#review: rovingFocus keeps the tab stop on a pressed item (aria-pressed) when it attaches', async () => {
  const { rovingFocus } = await import('../src/roving-focus.ts')
  document.body.innerHTML = '<div id="g"><button aria-pressed="false">a</button><button aria-pressed="true">b</button></div>'
  const stop = rovingFocus(document.getElementById('g')!, { items: 'button' })
  const [a, b] = [...document.querySelectorAll('button')]
  expect([a!.tabIndex, b!.tabIndex]).toEqual([-1, 0])
  stop()
})

test('#689 position, right to left: align start lines the floating element up with the anchor\'s right edge', () => {
  document.body.innerHTML = '<div dir="rtl"><button id="a">a</button><div id="f">f</div></div>'
  const anchor = document.getElementById('a')!
  const floating = document.getElementById('f')!
  const rect = (x: number, y: number, w: number, h: number) => () => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON() {} }) as DOMRect
  Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true })
  Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
  anchor.getBoundingClientRect = rect(300, 100, 80, 20)
  floating.getBoundingClientRect = rect(0, 0, 120, 50)
  position(floating, anchor, { align: 'start' })()
  expect(floating.style.left).toBe('260px') // 380 − 120: right edges together
  expect(floating.style.getPropertyValue('--transform-origin')).toBe('right top')
})

test('#1258 position: a boundary to flip and clamp within, with padding; without one, the window as before', () => {
  document.body.innerHTML = '<div id="stage"><button id="a">a</button><div id="f">f</div></div>'
  const anchor = document.getElementById('a')!
  const floating = document.getElementById('f')!
  const stage = document.getElementById('stage')!
  const rect = (x: number, y: number, w: number, h: number) => () => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON() {} }) as DOMRect
  Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true })
  Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
  stage.getBoundingClientRect = rect(50, 50, 300, 300) // 50..350 both ways
  anchor.getBoundingClientRect = rect(60, 280, 40, 20) // near the stage's bottom and left edges
  floating.getBoundingClientRect = rect(0, 0, 120, 100)
  position(floating, anchor, { boundary: stage, padding: 8 })()
  expect(floating.dataset.side).toBe('top') // 350 − 300 − 4 − 8 = 38 below: too little, though the window has room
  expect(floating.style.top).toBe('176px') // 280 − 4 − 100
  expect(floating.style.left).toBe('58px') // centred would be 20: clamped to 50 + 8
  expect(floating.style.getPropertyValue('--available-height')).toBe('218px') // 280 − 50 − 4 − 8
  expect(floating.style.getPropertyValue('--available-width')).toBe('284px') // 300 − 2 × 8
  // a function gives the rect (a scrolling panel's, say)
  position(floating, anchor, { boundary: () => stage.getBoundingClientRect() })()
  expect(floating.dataset.side).toBe('top')
  expect(floating.style.left).toBe('50px')
  // without a boundary: the window, unchanged
  position(floating, anchor)()
  expect(floating.dataset.side).toBe('bottom')
  expect(floating.style.left).toBe('20px')
  expect(floating.style.getPropertyValue('--available-width')).toBe('1000px')
})

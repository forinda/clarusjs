// @vitest-environment happy-dom
// #2039: hidden items ([hidden], inside a [hidden] element, display: none) are skipped like disabled ones, by the
// arrows, the Tab stop and typeahead.
import { afterEach, expect, test } from 'vitest'
import { rovingFocus, typeahead } from '../src/index.ts'

afterEach(() => { document.body.innerHTML = '' })
const html = (s: string) => { document.body.innerHTML = s; return document.body.firstElementChild as HTMLElement }
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const focused = () => (document.activeElement as HTMLElement)?.textContent

test('#2039 rovingFocus: the arrows skip hidden items (a filtered list)', () => {
  const bar = html('<div><button>a</button><button hidden>b</button><button style="display:none">c</button><span hidden><button>x</button></span><button>d</button></div>')
  const stop = rovingFocus(bar)
  ;(bar.firstElementChild as HTMLElement).focus()
  key(document.activeElement!, 'ArrowRight')
  expect(focused()).toBe('d')
  key(document.activeElement!, 'ArrowRight')
  expect(focused()).toBe('a') // loops past the hidden ones too
  key(document.activeElement!, 'End')
  expect(focused()).toBe('d')
  stop()
})

test('#2039 rovingFocus: the Tab stop is not given to a hidden first item, and moves when the current one is hidden', async () => {
  const bar = html('<div><button hidden>a</button><button>b</button><button>c</button></div>')
  const stop = rovingFocus(bar)
  const [a, b, c] = [...bar.querySelectorAll('button')]
  expect([a!.tabIndex, b!.tabIndex, c!.tabIndex]).toEqual([-1, 0, -1])
  b!.hidden = true
  c!.focus() // focus follows; then b's hidden: the stop stays on c
  expect([b!.tabIndex, c!.tabIndex]).toEqual([-1, 0])
  stop()
})

test('#2039 typeahead: a hidden item is not matched', () => {
  const list = html('<ul><li tabindex="-1">apple</li><li tabindex="-1" hidden>banana</li><li tabindex="-1">blueberry</li></ul>')
  const stop = typeahead(list, { items: 'li' })
  ;(list.firstElementChild as HTMLElement).focus()
  key(document.activeElement!, 'b')
  expect(focused()).toBe('blueberry')
  stop()
})

test('#2039 review: a group inside a hidden element keeps its Tab stop, and a hidden group keeps its current item', async () => {
  document.body.innerHTML = '<section hidden><div id="bar"><button>a</button><button aria-pressed="true">b</button></div></section>'
  const bar = document.getElementById('bar')!
  const stop = rovingFocus(bar)
  const [a, b] = [...bar.querySelectorAll('button')]
  expect([a!.tabIndex, b!.tabIndex]).toEqual([-1, 0]) // the marked item, though the whole section is hidden
  bar.hidden = true // the group itself hidden, then shown
  await new Promise((r) => setTimeout(r))
  bar.hidden = false
  await new Promise((r) => setTimeout(r))
  expect([a!.tabIndex, b!.tabIndex]).toEqual([-1, 0])
  stop()
})

test('#2039 review: active-descendant highlight survives its list being hidden and shown', async () => {
  document.body.innerHTML = '<input id="in" aria-controls="list"><ul id="list" role="listbox"><li role="option">a</li><li role="option">b</li></ul>'
  const input = document.getElementById('in')!, list = document.getElementById('list')!
  const stop = rovingFocus(input, { activeDescendant: true, orientation: 'vertical', items: '[role="option"]' })
  key(input, 'ArrowDown'); key(input, 'ArrowDown')
  expect(list.querySelector('[data-highlighted]')?.textContent).toBe('b')
  list.hidden = true
  await new Promise((r) => setTimeout(r))
  expect(list.querySelector('[data-highlighted]')?.textContent).toBe('b')
  stop()
})

test('#2039 review: typeahead in a list inside a hidden element still matches', () => {
  document.body.innerHTML = '<div hidden><ul id="l"><li tabindex="-1">apple</li><li tabindex="-1">banana</li></ul></div>'
  const list = document.getElementById('l')!
  let matched = ''
  const stop = typeahead(list, { items: 'li', onMatch: (i) => (matched = i.textContent!) })
  key(list, 'b')
  expect(matched).toBe('banana')
  stop()
})

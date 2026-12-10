// @vitest-environment happy-dom
// #830 P6/P7: a spread's `value` and `checked` set the field's property too, as [value] and [checked] do, so a field
// the user changed still follows; a key whose case changes between runs keeps its attribute.
import { afterEach, expect, test } from 'vitest'
import { spread } from '../../src/runtime/dom.ts'
import { scope, state } from '../../src/runtime/signals.ts'

afterEach(() => { document.body.innerHTML = '' })

const mount = (html: string, fn: () => unknown) => {
  document.body.innerHTML = `<cl-island c="p">${html}</cl-island>`
  return scope(() => spread(document.querySelector('cl-island')!, 0, fn, []))
}

test('P6: a spread value and checked follow state after the user typed or clicked', () => {
  const v = state('a')
  const on = state(true)
  mount('<div><input class="t" value="a" data-cl-a="0"></div>', () => ({ value: v.get() }))
  const t = document.querySelector('.t') as HTMLInputElement
  t.value = 'typed'
  v.set('ab')
  expect(t.getAttribute('value')).toBe('ab')
  expect(t.value).toBe('ab')
  mount('<div><input class="c" type="checkbox" checked data-cl-a="0"></div>', () => ({ checked: on.get() }))
  const c = document.querySelector('.c') as HTMLInputElement
  c.checked = false // the user unticked it
  on.set(false)
  on.set(true)
  expect(c.checked).toBe(true)
  on.set(false)
  expect(c.checked).toBe(false)
})

test('P6: at attach, a field typed in before the island attached keeps what was typed', () => {
  document.body.innerHTML = '<cl-island c="p"><div><input class="t" value="a" data-cl-a="0"></div></cl-island>'
  const t = document.querySelector('.t') as HTMLInputElement
  t.value = 'early'
  scope(() => spread(document.querySelector('cl-island')!, 0, () => ({ value: 'a' }), []))
  expect(t.value).toBe('early')
})

test('P7: a key whose case changes between runs keeps its attribute', () => {
  const n = state(0)
  mount('<div><p class="p" data-cl-a="0">x</p></div>', () => (n.get() === 0 ? { Title: 'A' } : { title: 'B' }))
  const p = document.querySelector('.p')!
  expect(p.getAttribute('title')).toBe('A')
  n.set(1)
  expect(p.getAttribute('title')).toBe('B')
  n.set(2)
  expect(p.getAttribute('title')).toBe('B')
})

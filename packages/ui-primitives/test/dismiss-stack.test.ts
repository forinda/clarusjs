// @vitest-environment happy-dom
// #2041: a layer's stop called twice (an effect's cleanup and an explicit close) leaves the other layers alone; an
// Escape a control inside already handled (preventDefault: a combobox closing its list) or one an IME is composing
// with doesn't close the layer.
import { afterEach, expect, test } from 'vitest'
import { dismiss } from '../src/index.ts'

afterEach(() => { document.body.innerHTML = '' })
const escape = (el: Element, init: KeyboardEventInit = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }))

test('#2041 stopping a layer twice leaves the other layers on the stack', () => {
  document.body.innerHTML = '<div id="outer"><div id="inner"></div></div>'
  const calls: string[] = []
  const stopOuter = dismiss(document.getElementById('outer')!, { onDismiss: (r) => calls.push('outer ' + r) })
  const stopInner = dismiss(document.getElementById('inner')!, { onDismiss: (r) => calls.push('inner ' + r) })
  stopInner()
  stopInner()
  escape(document.body)
  expect(calls).toEqual(['outer escape-key'])
  stopOuter()
})

test('#2041 an Escape a control inside handled (preventDefault) does not close the layer; the next one does', () => {
  document.body.innerHTML = '<div id="pop"><input id="field"></div>'
  const field = document.getElementById('field')!
  let listOpen = true
  field.addEventListener('keydown', (e) => { if (e.key === 'Escape' && listOpen) { listOpen = false; e.preventDefault() } })
  const calls: string[] = []
  const stop = dismiss(document.getElementById('pop')!, { onDismiss: (r) => calls.push(r) })
  escape(field)
  expect(calls).toEqual([])
  escape(field)
  expect(calls).toEqual(['escape-key'])
  stop()
})

test('#2041 an Escape while an IME composes (it cancels the composition) does not close the layer', () => {
  document.body.innerHTML = '<div id="pop"><input id="field"></div>'
  const calls: string[] = []
  const stop = dismiss(document.getElementById('pop')!, { onDismiss: (r) => calls.push(r) })
  escape(document.getElementById('field')!, { isComposing: true })
  expect(calls).toEqual([])
  stop()
})

// @vitest-environment happy-dom
// #2045: typeahead leaves keys typed in a text field inside the list to the field (a filter box), and reads a
// character outside the BMP (two UTF-16 units: 𝒳) as one.
import { afterEach, expect, test } from 'vitest'
import { typeahead } from '../src/index.ts'

afterEach(() => { document.body.innerHTML = '' })
const html = (s: string) => { document.body.innerHTML = s; return document.body.firstElementChild as HTMLElement }
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const focused = () => (document.activeElement as HTMLElement)?.textContent

test('#2045 typing in a text field inside the list types in it', () => {
  // contenteditable="true": happy-dom reads isContentEditable for that value only (browsers for "" too)
  const list = html('<div role="listbox"><input id="filter"><textarea id="note"></textarea><div contenteditable="true" id="rich"></div><div role="option" tabindex="-1">apple</div><div role="option" tabindex="-1">banana</div></div>')
  const stop = typeahead(list, { items: '[role="option"]' })
  for (const id of ['filter', 'note', 'rich']) {
    const field = document.getElementById(id) as HTMLElement
    field.focus()
    const event = new KeyboardEvent('keydown', { key: 'b', bubbles: true, cancelable: true })
    field.dispatchEvent(event)
    expect(event.defaultPrevented, id).toBe(false)
    expect(document.activeElement, id).toBe(field)
  }
  stop()
})

test('#2045 a character outside the BMP is searched, and repeated it cycles', () => {
  const list = html('<ul><li tabindex="-1">alpha</li><li tabindex="-1">𝒳 math</li><li tabindex="-1">𝒳 more</li></ul>')
  const stop = typeahead(list, { items: 'li' })
  ;(list.firstElementChild as HTMLElement).focus()
  key(document.activeElement!, '𝒳')
  expect(focused()).toBe('𝒳 math')
  key(document.activeElement!, '𝒳')
  expect(focused()).toBe('𝒳 more')
  stop()
})

// @vitest-environment happy-dom
// #1186: the toggle and callout blocks: their HTML without JavaScript (server and browser alike), their node views
// (a chevron with aria-expanded, a labelled emoji button), the commands and keys, and the callout's "! " rule.
import { afterEach, expect, test } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { createEditor } from './editors.ts'
import type { Editor } from '../src/core/editor.ts'
import { base } from '../src/extensions/base.ts'
import { history } from '../src/extensions/history.ts'
import { callout, toggle } from '../src/extensions/toggle-callout.ts'
import { renderHTML, validate } from '../src/server.ts'

afterEach(() => { document.body.innerHTML = '' })
const exts = [base, toggle, callout({ emoji: '💡' }), history]
const make = (value = '') => {
  const el = document.createElement('div')
  document.body.append(el)
  return { el, ed: createEditor({ element: el, extensions: exts, format: 'html', value }) }
}
const type = (ed: Editor, text: string) => {
  for (const ch of text) {
    const { view } = ed
    const { from, to } = view.state.selection
    if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, () => view.state.tr.insertText(ch, from, to)))) view.dispatch(view.state.tr.insertText(ch, from, to))
  }
}
const caretIn = (ed: Editor, text: string) => {
  let at = -1
  ed.view.state.doc.descendants((n, p) => { if (at < 0 && n.isText && n.text!.includes(text)) at = p + n.text!.indexOf(text) })
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, at)))
}

test('the server renders and validates both, as the browser\'s value does', () => {
  const html = '<div data-toggle="closed"><p>Summary</p><p>Hidden</p></div><aside data-callout="📌">Note</aside>'
  const result = validate(html, exts, { format: 'html' })
  expect(result.ok).toBe(true)
  expect(renderHTML((result as { doc: object }).doc, exts)).toBe(html)
  expect(make(html).ed.value.get()).toBe(html)
})

test('toggle: wraps the selection (its first block the summary); the chevron folds it, aria-expanded follows, and so does the key', () => {
  const { el, ed } = make('<p>Summary</p><p>Body</p>')
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1, ed.view.state.doc.content.size - 1)))
  expect(ed.run('toggle')).toBe(true)
  expect(ed.value.get()).toBe('<div data-toggle="open"><p>Summary</p><p>Body</p></div>')
  const chevron = el.querySelector<HTMLButtonElement>('[data-part="toggle-button"]')!
  expect(chevron.getAttribute('aria-expanded')).toBe('true')
  expect(chevron.getAttribute('aria-label')).toBe('Fold')
  chevron.click()
  expect(ed.value.get()).toBe('<div data-toggle="closed"><p>Summary</p><p>Body</p></div>')
  expect(el.querySelector('[data-part="toggle-button"]')!.getAttribute('aria-expanded')).toBe('false')
  caretIn(ed, 'Summary')
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }))
  expect(ed.value.get()).toBe('<div data-toggle="open"><p>Summary</p><p>Body</p></div>')
  expect(ed.run('fold')).toBe(true)
  expect(ed.value.get()).toContain('data-toggle="closed"')
})

test('callout: "! " starts one; the command sets its emoji or turns it back; the emoji is a labelled button that picks another', () => {
  const { el, ed } = make()
  type(ed, '! Heads up')
  expect(ed.value.get()).toBe('<aside data-callout="💡">Heads up</aside>')
  const button = el.querySelector<HTMLButtonElement>('[data-part="callout-emoji"]')!
  expect(button.textContent).toBe('💡')
  expect(button.getAttribute('aria-label')).toBe('Callout icon 💡: pick another')
  button.click()
  expect(ed.value.get()).toBe('<aside data-callout="📌">Heads up</aside>') // the next of the defaults
  expect(ed.run('callout', { emoji: '⚠️' })).toBe(true)
  expect(ed.value.get()).toBe('<aside data-callout="⚠️">Heads up</aside>')
  expect(ed.run('callout')).toBe(true) // again, no emoji: back to a paragraph
  expect(ed.value.get()).toBe('<p>Heads up</p>')
})

test('callout({ pick }) gives the app the choice: it gets the current emoji and a setter', () => {
  const picked: string[] = []
  const el = document.createElement('div')
  document.body.append(el)
  const ed = createEditor({ element: el, extensions: [base, callout({ pick: (current, set) => { picked.push(current); set('✅') } })], format: 'html', value: '<aside data-callout="💡">x</aside>' })
  el.querySelector<HTMLButtonElement>('[data-part="callout-emoji"]')!.click()
  expect(picked).toEqual(['💡'])
  expect(ed.value.get()).toBe('<aside data-callout="✅">x</aside>')
})

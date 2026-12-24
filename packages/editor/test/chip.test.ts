// @vitest-environment happy-dom
// #1185: chip(), an inline token configured per use: {{variable}} and #tag built from it alone, in the browser and on
// the server (validate, renderHTML, plainText, toMarkdown).
import { afterEach, expect, test } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { createEditor } from './editors.ts'
import type { Editor } from '../src/core/editor.ts'
import { plainText } from '../src/core/plain-text.ts'
import { base } from '../src/extensions/base.ts'
import { chip } from '../src/extensions/chip.ts'
import { history } from '../src/extensions/history.ts'
import { toMarkdown } from '../src/markdown.ts'
import { renderHTML, validate } from '../src/server.ts'

afterEach(() => { document.body.innerHTML = '' })
const variable = chip({
  name: 'variable',
  attrs: { name: {} },
  render: (a) => ['span', { 'data-var': a.name }, a.name],
  text: (a) => `{{${a.name}}}`,
  match: /\{\{(?<name>\w+)\}\}$/,
})
const tag = chip({ name: 'tag', attrs: { id: {}, label: {} }, text: (a) => '#' + a.label, markdown: (a) => `[#${a.label}](/tags/${a.id})` })
const exts = [base, variable, tag, history]
const make = (value = '') => {
  const el = document.createElement('div')
  document.body.append(el)
  return createEditor({ element: el, extensions: exts, format: 'html', value })
}
const type = (ed: Editor, text: string) => {
  for (const ch of text) {
    const { view } = ed
    const { from, to } = view.state.selection
    if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, () => view.state.tr.insertText(ch, from, to)))) view.dispatch(view.state.tr.insertText(ch, from, to))
  }
}

test('typed in full, {{name}} becomes a variable chip; its render, and the parse rule taken from it, round-trip', () => {
  const ed = make()
  type(ed, 'Hi {{first}}')
  expect(ed.value.get()).toBe('<p>Hi <span data-var="first">first</span></p>')
  expect(make(ed.value.get() as string).value.get()).toBe(ed.value.get())
})

test('the command inserts a chip in place of a range (a suggestion\'s pick), with a space; Backspace removes it whole', () => {
  const ed = make('<p>see #ma</p>')
  const end = ed.view.state.doc.content.size - 1
  expect(ed.run('tag', { id: 't1', label: 'marketing' }, { from: end - 3, to: end })).toBe(true)
  expect(ed.value.get()).toBe('<p>see <span data-chip="tag" data-id="t1" data-label="marketing">#marketing</span> </p>')
  const after = ed.view.state.doc.content.size - 2 // after the chip, before the space
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, after)))
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }))
  expect(ed.value.get()).toBe('<p>see  </p>')
})

test('the server: validate, renderHTML, plainText (given the extensions) and toMarkdown all know a chip', () => {
  const html = '<p>Dear <span data-var="name">name</span>, see <span data-chip="tag" data-id="t1" data-label="news">#news</span></p>'
  const result = validate(html, exts, { format: 'html' })
  expect(result.ok).toBe(true)
  const json = (result as { doc: object }).doc
  expect(renderHTML(json, exts)).toBe(html)
  expect(plainText(json, 'json', exts)).toBe('Dear {{name}}, see #news')
  expect(plainText(html, 'html')).toBe('Dear name, see #news') // HTML carries what render wrote
  expect(toMarkdown(json, exts)).toBe('Dear {{name}}, see [#news](/tags/t1)')
  expect(validate({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'tag', attrs: { id: 't1' } }] }] }, exts).ok).toBe(false) // a required attribute missing
})

test('a render that keeps no attribute in an HTML attribute needs parseDOM: said when the chip is made', () => {
  expect(() => chip({ name: 'bad', attrs: { x: {} }, render: (a) => ['span', a.x], text: (a) => a.x })).toThrow(/chip\("bad"\).*parseDOM/)
})

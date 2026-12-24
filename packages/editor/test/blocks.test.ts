// @vitest-environment happy-dom
// #1143: the block extensions (headings, lists, task lists, blockquote, strikethrough, horizontal rule, image), each
// with its commands, keys and Markdown shortcuts, and the same HTML in the browser, from renderHTML() and validate().
import { afterEach, expect, test } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { createEditor } from './editors.ts'
import type { Editor } from '../src/core/editor.ts'
import { richTextExtensions } from '../src/extensions/blocks.ts'
import { renderHTML, validate } from '../src/server.ts'

afterEach(() => { document.body.innerHTML = '' })
const exts = richTextExtensions()
const make = (value = '') => {
  const el = document.createElement('div')
  document.body.append(el)
  return createEditor({ element: el, extensions: exts, format: 'html', value })
}
/** Types as a person does: each character offered to the input rules first. */
const type = (ed: Editor, text: string) => {
  for (const ch of text) {
    const { view } = ed
    const { from, to } = view.state.selection
    const handled = view.someProp('handleTextInput', (f) => f(view, from, to, ch, () => view.state.tr.insertText(ch, from, to)))
    if (!handled) view.dispatch(view.state.tr.insertText(ch, from, to))
  }
}
const key = (ed: Editor, k: string, init: KeyboardEventInit = {}) => ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
const caretIn = (ed: Editor, text: string, offset = text.length) => {
  let at = -1
  ed.view.state.doc.descendants((n, p) => { if (at < 0 && n.isText && n.text!.includes(text)) at = p + n.text!.indexOf(text) + offset })
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, at)))
}

test('Markdown shortcuts make each block as you type', () => {
  const cases: [string, string][] = [
    ['## Title', '<h2>Title</h2>'],
    ['- item', '<ul><li><p>item</p></li></ul>'],
    ['1. first', '<ol><li><p>first</p></li></ol>'],
    ['> quoted', '<blockquote><p>quoted</p></blockquote>'],
    ['[ ] todo', '<ul data-type="task-list"><li data-checked="false"><p>todo</p></li></ul>'],
    ['[] todo', '<ul data-type="task-list"><li data-checked="false"><p>todo</p></li></ul>'], // as Notion types it
    ['~~gone~~', '<p><s>gone</s></p>'],
  ]
  for (const [typed, html] of cases) {
    const ed = make()
    type(ed, typed)
    expect(ed.value.get(), typed).toBe(html)
  }
  const ed = make()
  type(ed, '---')
  expect(ed.value.get()).toBe('<hr><p></p>')
})

test('commands: heading by level, lists, blockquote, strike, rule and a safe image', () => {
  const ed = make('<p>hello</p>')
  caretIn(ed, 'hello')
  expect(ed.run('heading', 2)).toBe(true)
  expect(ed.value.get()).toBe('<h2>hello</h2>')
  expect(ed.run('heading', 4)).toBe(false) // not one of the levels (1-3 by default)
  expect(ed.run('paragraph')).toBe(true)
  expect(ed.run('bulletList')).toBe(true)
  expect(ed.value.get()).toBe('<ul><li><p>hello</p></li></ul>')
  expect(ed.run('bulletList')).toBe(true) // again: out of the list
  expect(ed.value.get()).toBe('<p>hello</p>')
  expect(ed.run('blockquote')).toBe(true)
  expect(ed.value.get()).toBe('<blockquote><p>hello</p></blockquote>')
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 2, 7)))
  expect(ed.run('strike')).toBe(true)
  expect(ed.value.get()).toBe('<blockquote><p><s>hello</s></p></blockquote>')
  expect(ed.run('image', { src: 'javascript:alert(1)', alt: 'x' })).toBe(false)
  expect(ed.run('image', { src: 'https://example.com/a.png', alt: 'A' })).toBe(true)
  expect(ed.value.get()).toContain('<img src="https://example.com/a.png" alt="A">')
  expect(ed.run('horizontalRule')).toBe(true)
  expect(ed.value.get()).toContain('<hr>')
})

test('lists: Enter starts the next item, Enter on an empty one leaves the list, Tab nests and Shift+Tab lifts', () => {
  const ed = make('<ul><li><p>one</p></li></ul>')
  caretIn(ed, 'one')
  key(ed, 'Enter')
  type(ed, 'two')
  expect(ed.value.get()).toBe('<ul><li><p>one</p></li><li><p>two</p></li></ul>')
  key(ed, 'Tab')
  expect(ed.value.get()).toBe('<ul><li><p>one</p><ul><li><p>two</p></li></ul></li></ul>')
  key(ed, 'Tab', { shiftKey: true })
  expect(ed.value.get()).toBe('<ul><li><p>one</p></li><li><p>two</p></li></ul>')
  key(ed, 'Enter')
  key(ed, 'Enter')
  expect(ed.value.get()).toBe('<ul><li><p>one</p></li><li><p>two</p></li></ul><p></p>')
})

test('task lists: Enter starts an unchecked item; toggleTask ticks the one with the caret', () => {
  const ed = make('<ul data-type="task-list"><li data-checked="true"><p>done</p></li></ul>')
  caretIn(ed, 'done')
  key(ed, 'Enter')
  type(ed, 'next')
  expect(ed.value.get()).toBe('<ul data-type="task-list"><li data-checked="true"><p>done</p></li><li data-checked="false"><p>next</p></li></ul>')
  expect(ed.run('toggleTask')).toBe(true)
  expect(ed.value.get()).toContain('<li data-checked="true"><p>next</p></li>')
})

test('the server renders and validates the same HTML; an unsafe image is refused', () => {
  const html = '<h3>T</h3><ul><li><p>a</p></li></ul><ol start="3"><li><p>b</p></li></ol><blockquote><p><s>c</s></p></blockquote><hr><p><img src="https://example.com/i.png" alt="i"></p><ul data-type="task-list"><li data-checked="true"><p>d</p></li></ul>'
  const result = validate(html, exts, { format: 'html' })
  expect(result.ok).toBe(true)
  const json = (result as { doc: object }).doc
  expect(renderHTML(json, exts)).toBe(html)
  expect(make(html).value.get()).toBe(html) // the browser agrees
  expect(validate({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'image', attrs: { src: 'javascript:alert(1)', alt: '' } }] }] }, exts)).toEqual({ ok: false, error: expect.stringMatching(/unsafe URL/) })
  expect(renderHTML('<p><img src="javascript:alert(1)"></p>', exts, { format: 'html' })).toBe('<p></p>')
  expect(validate({ type: 'doc', content: [{ type: 'heading', attrs: { level: 6 }, content: [] }] }, exts).ok).toBe(false) // a level not offered
})

test('active("heading", level) is that level only; active("heading") any', () => {
  const ed = make('<h2>two</h2><p>text</p>')
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 2)))
  expect(ed.active('heading', 2)).toBe(true)
  expect(ed.active('heading', 1)).toBe(false)
  expect(ed.active('heading')).toBe(true)
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 8)))
  expect(ed.active('heading')).toBe(false)
})

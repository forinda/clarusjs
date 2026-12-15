// @vitest-environment happy-dom
// #1152: editorField(), the progressive field as a behaviour: a server <textarea> until it runs, then an editor with the
// extensions the app passes (a custom mark here), the text and caret carried over, posting with its form.
import { afterEach, expect, test, vi } from 'vitest'
import { editorField } from '../src/behaviours/field.ts'
import { editorOf } from '../src/core/registry.ts'
import { defineExtension } from '../src/core/extension.ts'
import { composerExtensions } from '../src/extensions/composer.ts'
import { toggleMark } from 'prosemirror-commands'

afterEach(() => { document.body.innerHTML = '' })
const strike = defineExtension({
  name: 'strike',
  marks: { strike: { parseDOM: [{ tag: 's' }], render: () => ['s', 0] } },
  commands: (schema) => ({ strike: () => toggleMark(schema.marks.strike!) }),
})
const kit = () => [...composerExtensions(), strike]

function page(textarea = '<textarea id="msg" name="msg" data-part="editor" aria-label="Message"></textarea><input type="hidden" name="msg-format" value="text">') {
  document.body.innerHTML = `<form>${textarea}<button>Post</button></form>`
  return { form: document.querySelector('form')!, textarea: document.querySelector('textarea')! }
}

test('the textarea becomes an editor with the app\'s extensions; the id moves to it, the text and caret carry over', () => {
  const { textarea } = page()
  textarea.value = 'hello'
  textarea.focus()
  textarea.setSelectionRange(2, 2)
  const stop = editorField(textarea, { extensions: kit(), format: 'html' })
  expect(document.querySelector('textarea')).toBeNull()
  const box = document.getElementById('msg')!
  expect(box.dataset.part).toBe('editor')
  const ed = editorOf(box)!
  expect(ed.value.get()).toBe('<p>hello</p>')
  expect(ed.view.state.selection.from).toBe(3) // after "he"
  expect(document.activeElement).toBe(ed.view.dom)
  expect(ed.view.dom.getAttribute('aria-label')).toBe('Message')
  ed.view.dispatch(ed.view.state.tr.setSelection((ed.view.state.selection.constructor as any).create(ed.view.state.doc, 1, 6)))
  expect(ed.run('strike')).toBe(true) // the custom mark's command
  expect(ed.value.get()).toBe('<p><s>hello</s></p>')
  stop()
  expect(document.querySelector('textarea')!.id).toBe('msg') // put back as it was
  expect(editorOf(document.getElementById('msg')!)).toBeUndefined()
})

test('untouched, it starts from the rich value; onChange follows the document', () => {
  const { textarea } = page()
  textarea.value = 'hi you'
  const changes: unknown[] = []
  editorField(textarea, { extensions: kit(), format: 'html', value: '<p>hi <s>you</s></p>', onChange: (v) => changes.push(v) })
  const ed = editorOf(document.getElementById('msg')!)!
  expect(ed.value.get()).toBe('<p>hi <s>you</s></p>')
  ed.view.dispatch(ed.view.state.tr.insertText('!', ed.view.state.doc.content.size - 1))
  expect(changes).toEqual(['<p>hi <s>you!</s></p>'])
})

test('in a form: the value and its format post under the textarea\'s name; Enter sends, then the form posts and it clears', () => {
  const { form, textarea } = page()
  const posted: [string, string][] = []
  form.addEventListener('submit', (e) => { e.preventDefault(); const d = new FormData(form); posted.push([String(d.get('msg')), String(d.get('msg-format'))]) })
  const onSend = vi.fn()
  editorField(textarea, { extensions: kit(), format: 'json', onSend })
  const ed = editorOf(document.getElementById('msg')!)!
  expect(form.querySelector<HTMLInputElement>('input[name=msg-format]')!.value).toBe('json')
  ed.view.dispatch(ed.view.state.tr.insertText('hi'))
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  expect(onSend).toHaveBeenCalledWith({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }] })
  expect(posted).toHaveLength(1)
  expect(JSON.parse(posted[0]![0])).toEqual(onSend.mock.calls[0]![0])
  expect(posted[0]![1]).toBe('json')
  expect(ed.view.state.doc.textContent).toBe('')
})

test('onSend returning false keeps the text and posts nothing; an invalid form sends nothing', () => {
  const { form, textarea } = page('<textarea id="msg" name="msg"></textarea><input name="title" required>')
  const submits = vi.fn((e: Event) => e.preventDefault())
  form.addEventListener('submit', submits)
  let ok = false
  const onSend = vi.fn(() => ok)
  editorField(textarea, { extensions: kit(), format: 'html', onSend })
  const ed = editorOf(document.getElementById('msg')!)!
  ed.view.dispatch(ed.view.state.tr.insertText('keep'))
  expect(ed.send()).toBe(false) // title is required: the form says so
  expect(onSend).not.toHaveBeenCalled()
  form.querySelector<HTMLInputElement>('[name=title]')!.value = 'x'
  expect(ed.send()).toBe(false) // onSend said no
  expect(ed.view.state.doc.textContent).toBe('keep')
  ok = true
  expect(ed.send()).toBe(true)
  expect(submits).toHaveBeenCalledTimes(1)
})

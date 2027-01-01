// @vitest-environment happy-dom
// #2074 P4: an extension is plain data, so options, reuse, order, lifecycle and per-editor state need no API of their
// own. The recipes in /guide/editor-composer#options-reuse-and-order, run as written.
import { afterEach, expect, test } from 'vitest'
import { createEditor } from './editors.ts'
import { defineExtension } from '../src/core/extension.ts'
import { definePlugin } from '../src/core/plugin.ts'
import { base } from '../src/extensions/base.ts'
import { bold, italic } from '../src/extensions/marks.ts'
import { Selection, toggleMark } from '../src/pm.ts'
import type { Editor } from '../src/core/editor.ts'

afterEach(() => { document.body.innerHTML = '' })
const mount = () => { const el = document.createElement('div'); document.body.append(el); return el }
// Mod and the key, Shift as asked; true when a handler took it
const mod = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true }
const key = (ed: Editor, k: string, shift = false) =>
  !ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: k, ...mod, shiftKey: shift, bubbles: true, cancelable: true }))

// recipe: options, through a function that makes the extension
function highlight(options: { tag?: 'mark' | 'span' } = {}) {
  const tag = options.tag ?? 'mark'
  return defineExtension({
    name: 'highlight',
    marks: { highlight: { parseDOM: [{ tag }], render: () => [tag, { class: 'highlight' }, 0] } },
    commands: (schema) => ({ highlight: () => toggleMark(schema.marks.highlight!) }),
  })
}

test('options: a function that makes the extension', () => {
  const ed = createEditor({ element: mount(), extensions: [base, highlight({ tag: 'span' })], format: 'html', value: '<p>hi</p>' })
  ed.view.dispatch(ed.view.state.tr.setSelection(Selection.atStart(ed.view.state.doc)))
  ed.commands.highlight()
  ed.view.dispatch(ed.view.state.tr.insertText('yo'))
  expect(ed.value.get()).toBe('<p><span class="highlight">yo</span>hi</p>')
})

// recipe: reuse, by spreading an extension and calling the parts it replaces
const boldPlus = defineExtension({
  ...bold,
  name: 'boldPlus',
  keys: (schema) => ({ ...bold.keys!(schema), 'Mod-Shift-b': toggleMark(schema.marks.strong!) }),
})

test('reuse: spread an extension, keep its keys and add one; its commands stay typed', () => {
  const ed = createEditor({ element: mount(), extensions: [base, boldPlus], format: 'html', value: '<p>hi</p>' })
  ed.view.dispatch(ed.view.state.tr.setSelection(Selection.atStart(ed.view.state.doc)))
  expect(key(ed, 'b', true)).toBe(true) // the added key
  ed.view.dispatch(ed.view.state.tr.insertText('a'))
  expect(key(ed, 'b')).toBe(true) // bold's own Mod-b, kept
  ed.view.dispatch(ed.view.state.tr.insertText('b'))
  expect(ed.value.get()).toBe('<p><strong>a</strong>bhi</p>')
  expect(ed.commands.bold()).toBe(true) // typed from bold's commands
})

test('order: the list decides; an earlier extension takes a key first, a later command of the same name wins', () => {
  const taken: string[] = []
  const first = defineExtension({ name: 'first', keys: () => ({ 'Mod-b': () => (taken.push('first'), true) }) })
  const ed = createEditor({ element: mount(), extensions: [base, first, bold], format: 'html', value: '<p>hi</p>' })
  expect(key(ed, 'b')).toBe(true)
  expect(taken).toEqual(['first'])
  expect(ed.value.get()).toBe('<p>hi</p>') // bold's Mod-b never ran

  const loud = defineExtension({ name: 'loud', commands: () => ({ italic: () => () => (taken.push('loud'), true) }) })
  const ed2 = createEditor({ element: mount(), extensions: [base, italic, loud], format: 'html', value: '<p>hi</p>' })
  ed2.run('italic')
  expect(taken).toEqual(['first', 'loud'])
})

// recipe: lifecycle, through the extension's plugins; and state for each editor, kept by editor
function wordCount() {
  const counts = new WeakMap<Editor, number>()
  const count = (editor: Editor) => counts.set(editor, editor.view.state.doc.textBetween(0, editor.view.state.doc.content.size, ' ', ' ').split(/\s+/).filter(Boolean).length)
  const extension = defineExtension({
    name: 'wordCount',
    use: [definePlugin({
      mount: (editor) => { count(editor); return () => counts.delete(editor) },
      change: (editor, { doc }) => { if (doc) count(editor) },
    })],
  })
  return { extension, words: (editor: Editor) => counts.get(editor) ?? 0 }
}

test('lifecycle and per-editor state: a plugin mounts, follows changes and cleans up, one count per editor', () => {
  const { extension, words } = wordCount()
  const a = createEditor({ element: mount(), extensions: [base, extension], format: 'html', value: '<p>one two</p>' })
  const b = createEditor({ element: mount(), extensions: [base, extension], format: 'html', value: '<p>three</p>' })
  expect([words(a), words(b)]).toEqual([2, 1])
  a.view.dispatch(a.view.state.tr.insertText('zero ', 1))
  expect([words(a), words(b)]).toEqual([3, 1])
  a.destroy()
  expect(words(a)).toBe(0)
  expect(words(b)).toBe(1)
})

test('per-editor state: words on either side of a paragraph break count apart', () => {
  const { extension, words } = wordCount()
  const ed = createEditor({ element: mount(), extensions: [base, extension], format: 'html', value: '<p>one</p><p>two</p>' })
  expect(words(ed)).toBe(2)
})

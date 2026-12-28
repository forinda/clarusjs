// @vitest-environment happy-dom
// createEditor and the editor behaviour: the value as a signal in the chosen format, Enter to send (never mid-
// composition), the empty and over-limit guards, undo, and clean-up.
import { afterEach, expect, test, vi } from 'vitest'
import { state } from 'clarusjs/runtime'
import { Plugin, Selection } from 'prosemirror-state'
import { composerExtensions } from '../src/extensions/composer.ts'
import { createEditor as create, type Editor } from '../src/core/editor.ts'
import { defineExtension } from '../src/core/extension.ts'
import { editor as editorBehaviour, editorOf } from '../src/behaviours/editor.ts'

// each view destroyed: a focused one's selection timer (20 ms, prosemirror-view's focus handler) would otherwise fire
// after the DOM environment is gone (document is not defined); a destroyed view's timer does nothing
const editors: Editor[] = []
const createEditor: typeof create = (options) => { const ed = create(options); editors.push(ed); return ed }
afterEach(() => {
  for (const ed of editors.splice(0)) ed.destroy()
  document.body.innerHTML = ''
})
const mount = () => { const el = document.createElement('div'); document.body.append(el); return el }
const type = (ed: Editor, text: string) => ed.view.dispatch(ed.view.state.tr.insertText(text))
const key = (ed: Editor, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  ed.view.dom.dispatchEvent(event)
  return event
}
const mod = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true }

test('the value follows the document, in the chosen format', () => {
  const json = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json' })
  type(json, 'hi')
  expect(json.value.get()).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }] })
  const html = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html', value: '<p>a <strong>b</strong></p>' })
  expect(html.value.get()).toBe('<p>a <strong>b</strong></p>')
  html.view.dispatch(html.view.state.tr.insertText('!', html.view.state.doc.content.size - 1)) // at the end
  expect(html.value.get()).toBe('<p>a <strong>b!</strong></p>')
  // set from outside (a parent's [(value)]): the document follows
  html.value.set('<p>new</p>')
  expect(html.view.state.doc.textContent).toBe('new')
})

test('Enter sends the value and clears; Shift+Enter is a new line', () => {
  const onSend = vi.fn()
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html', onSend })
  type(ed, 'one')
  expect(key(ed, 'Enter', { shiftKey: true }).defaultPrevented).toBe(true)
  type(ed, 'two')
  expect(onSend).not.toHaveBeenCalled()
  key(ed, 'Enter')
  expect(onSend).toHaveBeenCalledWith('<p>one<br>two</p>')
  expect(ed.view.state.doc.textContent).toBe('')
})

test('Enter while an input method is composing does not send', () => {
  const onSend = vi.fn()
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', onSend })
  type(ed, 'にほん')
  expect(key(ed, 'Enter', { isComposing: true }).defaultPrevented).toBe(false)
  expect(key(ed, 'Enter', { keyCode: 229 } as KeyboardEventInit).defaultPrevented).toBe(false)
  expect(onSend).not.toHaveBeenCalled()
  expect(ed.view.state.doc.childCount).toBe(1) // and no new paragraph either
})

test('an empty or whitespace-only composer, or one over its limit, does not send', () => {
  const onSend = vi.fn()
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', onSend, maxLength: 3 })
  key(ed, 'Enter')
  type(ed, '   ')
  expect(ed.send()).toBe(false)
  ed.clear()
  type(ed, 'abcd')
  expect(ed.length.get()).toBe(4)
  expect(key(ed, 'Enter').defaultPrevented).toBe(true) // swallowed: no new line either
  expect(ed.view.state.doc.textContent).toBe('abcd')
  expect(onSend).not.toHaveBeenCalled()
  ed.view.dispatch(ed.view.state.tr.delete(4, 5))
  expect(ed.send()).toBe(true)
  expect(onSend).toHaveBeenCalledTimes(1)
})

test('in a code block Enter is a new line, and Mod-Enter sends', () => {
  const onSend = vi.fn()
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', onSend })
  ed.run('codeBlock')
  type(ed, 'let a')
  key(ed, 'Enter')
  type(ed, 'let b')
  expect(ed.view.state.doc.textContent).toBe('let a\nlet b')
  expect(onSend).not.toHaveBeenCalled()
  key(ed, 'Enter', mod)
  expect(onSend).toHaveBeenCalledTimes(1)
})

test('commands by name, can() and active(); Mod-z undoes', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json' })
  type(ed, 'hello')
  expect(ed.can('link', 'https://x.dev')).toBe(false) // nothing selected
  ed.view.dispatch(ed.view.state.tr.setSelection((ed.view.state.selection.constructor as any).create(ed.view.state.doc, 1, 6)))
  expect(ed.run('bold')).toBe(true)
  expect(ed.active('bold')).toBe(true)
  expect(ed.active('strong')).toBe(true)
  expect(ed.run('nope')).toBe(false)
  key(ed, 'z', mod)
  key(ed, 'z', mod)
  expect(ed.view.state.doc.textContent).toBe('')
})

test('the editable is a labelled, multi-line textbox; read-only says so', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions({ placeholder: 'Reply…' }), format: 'json', label: 'Message' })
  const dom = ed.view.dom
  expect([dom.getAttribute('role'), dom.getAttribute('aria-multiline'), dom.getAttribute('aria-label'), dom.getAttribute('aria-placeholder')]).toEqual(['textbox', 'true', 'Message', 'Reply…'])
  expect(dom.hasAttribute('data-empty')).toBe(true)
  type(ed, 'x')
  expect(dom.hasAttribute('data-empty')).toBe(false)
  const ro = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', editable: false })
  expect(ro.view.dom.getAttribute('aria-readonly')).toBe('true')
  expect(ro.view.dom.getAttribute('contenteditable')).toBe('false')
})

test('the behaviour: editorOf finds the instance; the dispose removes the view and forgets it', () => {
  const el = mount()
  const dispose = editorBehaviour(el, { extensions: composerExtensions(), format: 'json' })
  expect(editorOf(el)!.view.dom.parentElement).toBe(el)
  dispose()
  expect(el.querySelector('[contenteditable]')).toBeNull()
  expect(editorOf(el)).toBeUndefined()
})

test("the server's renderHTML matches the browser's HTML for the same document", async () => {
  const { renderHTML } = await import('../src/server.ts')
  const exts = composerExtensions()
  const p = (...content: object[]) => ({ type: 'paragraph', content })
  const json = { type: 'doc', content: [
    p({ type: 'text', text: 'a <b> & ' }, { type: 'text', text: 'bold', marks: [{ type: 'strong' }, { type: 'em' }] }, { type: 'hard_break' }, { type: 'text', text: 'link', marks: [{ type: 'link', attrs: { href: '/x?a=1&b="2"' } }] }, { type: 'mention', attrs: { id: 'u"1', label: 'Mara' } }),
    { type: 'code_block', content: [{ type: 'text', text: 'if (a < b) {\n}' }] },
    p({ type: 'text', text: 'inline', marks: [{ type: 'code' }] }),
  ] }
  const ed = createEditor({ element: mount(), extensions: exts, format: 'html', value: renderHTML(json, exts) })
  expect(ed.value.get()).toBe(renderHTML(json, exts))
  const fromJson = createEditor({ element: mount(), extensions: exts, format: 'html' })
  fromJson.value.set(renderHTML(json, exts))
  expect(fromJson.view.state.doc.toJSON()).toEqual(json)
})

test('starting from a textarea\'s text: blank lines make paragraphs, a line break a hard break, the caret kept', async () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', text: { value: 'a\n\nb', caret: 3 } })
  expect(ed.view.state.doc.toJSON()).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] })
  expect(ed.view.state.selection.from).toBe(4) // just before "b"
  const lines = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', text: { value: '  x\ny' } })
  expect(lines.view.state.doc.firstChild!.toJSON().content).toEqual([{ type: 'text', text: '  x' }, { type: 'hard_break' }, { type: 'text', text: 'y' }])
  expect(lines.view.state.selection.from).toBe(lines.view.state.doc.content.size - 1) // no caret given: the end
  expect(lines.value.get()).toEqual(lines.view.state.doc.toJSON())
})

test('plainText: what a textarea shows for a value, from JSON or HTML, on the server too', async () => {
  const { plainText } = await import('../src/core/plain-text.ts')
  const json = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi ' }, { type: 'mention', attrs: { id: 'u', label: 'Mara' } }, { type: 'hard_break' }, { type: 'text', text: 'x' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'y' }] }] }
  expect(plainText(json, 'json')).toBe('Hi @Mara\nx\n\ny')
  expect(plainText(JSON.stringify(json), 'json')).toBe('Hi @Mara\nx\n\ny')
  expect(plainText('<p>a &amp; <b>b</b><br>c</p><p>&lt;d&gt;</p>', 'html')).toBe('a & b\nc\n\n<d>')
  expect(plainText('', 'json')).toBe('')
})

test('files pasted or dropped go to onFiles, not into the document; the state signal follows every change', async () => {
  const { Slice } = await import('prosemirror-model')
  const onFiles = vi.fn()
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', onFiles })
  const file = new File(['x'], 'a.png', { type: 'image/png' })
  expect(ed.view.someProp('handlePaste', (f) => f(ed.view, { clipboardData: { files: [file] } } as any, Slice.empty, false))).toBe(true)
  expect(ed.view.someProp('handleDrop', (f) => f(ed.view, { dataTransfer: { files: [file] }, preventDefault() {} } as any, Slice.empty, false))).toBe(true)
  expect(onFiles.mock.calls).toEqual([[[file]], [[file]]])
  expect(ed.view.someProp('handlePaste', (f) => f(ed.view, { clipboardData: { files: [] } } as any, Slice.empty, false)) ?? false).toBe(false)
  const seen: number[] = []
  const { effect } = await import('clarusjs/runtime')
  const stop = effect(() => { seen.push(ed.state.get().selection.from) })
  type(ed, 'ab')
  ed.view.dispatch(ed.view.state.tr.setSelection((ed.view.state.selection.constructor as any).create(ed.view.state.doc, 2)))
  stop()
  expect(seen).toEqual([1, 3, 2]) // "ab" in one transaction, then the caret moved
})

test('onSend returning false keeps the text (a send the app refused)', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', onSend: () => false })
  type(ed, 'keep me')
  expect(ed.send()).toBe(false)
  expect(ed.view.state.doc.textContent).toBe('keep me')
})

test("plainText takes every format a field posts: 'text' as a textarea sent it, LF line endings; an unknown format gives ''", async () => {
  const { plainText } = await import('../src/core/plain-text.ts')
  const posted: import('../src/core/plain-text.ts').Format = 'text'
  expect(plainText('a\r\nb\r\n\r\nc ', posted)).toBe('a\nb\n\nc ') // as plainText gives the same content from JSON
  expect(plainText('<b>x</b>', 'text')).toBe('<b>x</b>') // text is text, never parsed as HTML
  expect(plainText('<p>x</p>', 'markdown' as never)).toBe('')
  expect(plainText({ content: [] }, 'text')).toBe('')
  // it loads no editor code: no runtime imports at all
  const { readFileSync } = await import('node:fs')
  expect(readFileSync(`${import.meta.dirname}/../src/core/plain-text.ts`, 'utf8')).not.toMatch(/^import (?!type )/m)
})

test('plainText never throws on bad input: an out-of-range character reference, a surrogate, broken JSON', async () => {
  const { plainText } = await import('../src/core/plain-text.ts')
  expect(plainText('<p>a&#99999999;b&#xD800;c&#x;</p>', 'html')).toBe('a�b�c&#x;')
  expect(plainText('{not json', 'json')).toBe('')
  expect(plainText({ content: 'nope' }, 'json')).toBe('')
})

test('review: an Enter just after compositionend sends outside Safari (Android sends its Enter that way)', () => {
  const onSend = vi.fn()
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', onSend })
  type(ed, 'hello')
  ed.view.dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
  key(ed, 'Enter')
  expect(onSend).toHaveBeenCalledTimes(1)
})

test('reshape: over and maxLength for the count and Send parts; caret puts the cursor into a rich value by its text offset', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', maxLength: 3 })
  expect([ed.maxLength, ed.over.get()]).toEqual([3, false])
  type(ed, 'abcd')
  expect(ed.over.get()).toBe(true)
  // "Hi @Mara x\n\nend": offset 9 is just after "Hi @Mara " (the mention counts as "@Mara")
  const value = { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Hi ' }, { type: 'mention', attrs: { id: 'm', label: 'Mara' } }, { type: 'text', text: ' x', marks: [{ type: 'strong' }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'end' }] },
  ] }
  const at = (caret: number) => createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', value, caret }).view.state.selection.from
  expect(at(0)).toBe(1)
  expect(at(3)).toBe(4) // before the mention
  expect(at(9)).toBe(6) // after "Hi @Mara " : mention (1 position) then " "
  expect(at(10)).toBe(7) // the end of the first paragraph
  expect(at(11)).toBe(7) // between the two line breaks that part them: still its end
  expect(at(12)).toBe(9) // the start of "end"
  expect(at(99)).toBe(12) // past the end: the end
})

test('a copy of the current value set from outside (a parent passing [(value)] back) changes nothing', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json' })
  type(ed, 'abc')
  const doc = ed.view.state.doc
  ed.value.set(structuredClone(ed.value.get()) as object)
  expect(ed.view.state.doc).toBe(doc) // not replaced: the caret and history stay
  ed.value.set({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'new' }] }] })
  expect(ed.view.state.doc.textContent).toBe('new')
})

test('#1164: an editor without onSend has no send: Enter is a new line, Mod-Enter is left to other handlers', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html', value: '<p>Hello</p>' })
  ed.view.dispatch(ed.view.state.tr.setSelection(Selection.atEnd(ed.view.state.doc)))
  expect(key(ed, 'Enter', mod).defaultPrevented).toBe(false)
  expect(ed.view.state.doc.textContent).toBe('Hello')
  key(ed, 'Enter')
  expect(ed.view.state.doc.childCount).toBe(2) // a new paragraph, not a send
  expect(ed.view.state.doc.textContent).toBe('Hello')
  expect(ed.send()).toBe(false)
  expect(ed.view.state.doc.textContent).toBe('Hello')
})

test('#1233: a plugin view reads the new value while the view updates', () => {
  const seen: [string, string][] = []
  let ed!: Editor
  ed = createEditor({
    element: mount(), format: 'html', value: '<p>a</p>',
    extensions: [...composerExtensions(), { name: 'probe', plugins: () => [new Plugin({ view: () => ({ update: (view) => { seen.push([ed.value.get() as string, view.state.doc.textContent]) } }) })] }],
  })
  type(ed, 'b')
  expect(seen.at(-1)).toEqual(['<p>ba</p>', 'ba'])
})

test('#1142: an extension\'s Enter, Shift-Enter and Mod-Enter run before the built-in handling, never mid-composition', () => {
  const ran: string[] = []
  const mark = (name: string) => () => (ran.push(name), true)
  const list = defineExtension({ name: 'list', keys: () => ({ Enter: mark('Enter'), 'Shift-Enter': mark('Shift-Enter'), 'Mod-Enter': mark('Mod-Enter') }) })
  for (const enterSends of [true, false]) {
    ran.length = 0
    const onSend = vi.fn()
    const ed = createEditor({ element: mount(), extensions: [...composerExtensions(), list], format: 'html', onSend, enterSends })
    type(ed, 'hi')
    expect(key(ed, 'Enter').defaultPrevented).toBe(true)
    key(ed, 'Enter', { shiftKey: true })
    key(ed, 'Enter', mod)
    expect(ran).toEqual(['Enter', 'Shift-Enter', 'Mod-Enter'])
    expect(onSend).not.toHaveBeenCalled()
    // an input method confirming a word: the extension's key doesn't run either
    expect(key(ed, 'Enter', { isComposing: true }).defaultPrevented).toBe(false)
    expect(key(ed, 'Enter', { keyCode: 229 } as KeyboardEventInit).defaultPrevented).toBe(false)
    expect(ran).toHaveLength(3)
  }
})

test('#1142: an extension that leaves Enter alone (returns false) keeps Enter to send', () => {
  const list = defineExtension({ name: 'list', keys: () => ({ Enter: () => false }) })
  const onSend = vi.fn()
  const ed = createEditor({ element: mount(), extensions: [...composerExtensions(), list], format: 'html', onSend })
  type(ed, 'hi')
  key(ed, 'Enter')
  expect(onSend).toHaveBeenCalledTimes(1)
})

test('#1140: active() asks an extension first (with arguments), looks at ancestors for a node, and matches attributes', () => {
  const lists = defineExtension({
    name: 'lists',
    nodes: {
      bullet_list: { group: 'block', content: 'list_item+', parseDOM: [{ tag: 'ul' }], render: () => ['ul', 0] },
      list_item: { content: 'paragraph block*', parseDOM: [{ tag: 'li' }], render: () => ['li', 0] },
      heading: { group: 'block', content: 'inline*', attrs: { level: { default: 1 } }, parseDOM: [1, 2].map((level) => ({ tag: `h${level}`, attrs: { level } })), render: (n) => [`h${n.attrs.level}`, 0] },
    },
    active: () => ({ heading: (state, level?: number) => state.selection.$from.parent.type.name === 'heading' && (level === undefined || state.selection.$from.parent.attrs.level === level) }),
  })
  const ed = createEditor({ element: mount(), extensions: [...composerExtensions(), lists], format: 'html', value: '<h2>Title</h2><ul><li><p>item</p></li></ul>' })
  const at = (text: string) => {
    let pos = 0
    ed.view.state.doc.descendants((n, p) => { if (n.isText && n.text === text) pos = p + 1 })
    ed.view.dispatch(ed.view.state.tr.setSelection(Selection.near(ed.view.state.doc.resolve(pos))))
  }
  at('Title')
  expect(ed.active('heading')).toBe(true)
  expect(ed.active('heading', 2)).toBe(true)
  expect(ed.active('heading', 1)).toBe(false)
  expect(ed.active('bulletList')).toBe(false)
  at('item')
  expect(ed.active('heading')).toBe(false)
  expect(ed.active('bulletList')).toBe(true) // an ancestor, by command-style name
  expect(ed.active('bullet_list')).toBe(true)
  expect(ed.active('list_item')).toBe(true)
  expect(ed.active('paragraph')).toBe(true)
  // without an extension's own: attributes match a node's, any ancestor's
  ed.view.dispatch(ed.view.state.tr.setSelection(Selection.atStart(ed.view.state.doc)))
  const plain = createEditor({ element: mount(), extensions: [...composerExtensions(), defineExtension({ ...lists, active: undefined })], format: 'html', value: '<h2>Title</h2>' })
  plain.view.dispatch(plain.view.state.tr.setSelection(Selection.atStart(plain.view.state.doc)))
  expect(plain.active('heading', { level: 2 })).toBe(true)
  expect(plain.active('heading', { level: 1 })).toBe(false)
})

test('select(from, to) selects text (kept inside the document) and focuses', async () => {
  const el = document.createElement('div')
  document.body.append(el)
  const ed = createEditor({ element: el, extensions: composerExtensions(), format: 'html', value: '<p>hello</p>' })
  ed.select(2, 4)
  expect([ed.view.state.selection.from, ed.view.state.selection.to]).toEqual([2, 4])
  ed.select(99)
  expect(ed.view.state.selection.empty && ed.view.state.selection.from).toBe(6)
  expect(document.activeElement).toBe(ed.view.dom)
})
test('#1141: editable is a signal: off, the field is read-only (contenteditable, aria-readonly) and commands refuse; on again, it edits', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html', value: '<p>hi</p>' })
  expect(ed.editable.get()).toBe(true)
  expect(ed.view.dom.getAttribute('contenteditable')).toBe('true')
  expect(ed.view.dom.hasAttribute('aria-readonly')).toBe(false)
  ed.editable.set(false)
  expect(ed.view.editable).toBe(false)
  expect(ed.view.dom.getAttribute('contenteditable')).toBe('false')
  expect(ed.view.dom.getAttribute('aria-readonly')).toBe('true')
  ed.view.dispatch(ed.view.state.tr.setSelection(Selection.atStart(ed.view.state.doc)))
  expect(ed.can('bold')).toBe(false)
  expect(ed.run('undo')).toBe(false)
  // a transaction of the app's own (a reply streaming in) still applies
  ed.view.dispatch(ed.view.state.tr.insertText('!', ed.view.state.doc.content.size - 1))
  expect(ed.value.get()).toBe('<p>hi!</p>')
  ed.editable.set(true)
  expect(ed.view.dom.getAttribute('contenteditable')).toBe('true')
  expect(ed.view.dom.hasAttribute('aria-readonly')).toBe(false)
  expect(ed.can('bold')).toBe(true)
  const fixed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html', editable: false })
  expect(fixed.editable.get()).toBe(false)
  expect(fixed.view.dom.getAttribute('aria-readonly')).toBe('true')
})
test('#1231: canSend decides what Enter and send() send: attachments and no text, here; the default is unchanged', () => {
  const onSend = vi.fn()
  const files: string[] = []
  const ed = createEditor({
    element: mount(), extensions: composerExtensions(), format: 'html', onSend,
    canSend: ({ blank, over }) => !over && (!blank || files.length > 0),
  })
  key(ed, 'Enter')
  expect(onSend).not.toHaveBeenCalled() // blank, nothing attached
  files.push('photo.png')
  expect(key(ed, 'Enter').defaultPrevented).toBe(true)
  expect(onSend).toHaveBeenCalledTimes(1)
  // what canSend is given
  let seen: { text: string; blank: boolean; over: boolean; editor: Editor } | undefined
  const other = createEditor({
    element: mount(), extensions: composerExtensions(), format: 'json', onSend, maxLength: 2,
    canSend: ({ doc, blank, over, editor }) => { seen = { text: doc.textContent, blank, over, editor }; return false },
  })
  type(other, 'abc')
  expect(other.send()).toBe(false)
  expect(seen).toEqual({ text: 'abc', blank: false, over: true, editor: other })
  expect(other.view.state.doc.textContent).toBe('abc') // not sent, not cleared
})

test('#1155: sendable follows the document through the same check as send(): blank, over the limit, or canSend', () => {
  let files = 0
  const flag = state(0)
  const ed = createEditor({
    element: mount(), extensions: composerExtensions(), format: 'json', onSend: () => {}, maxLength: 3,
    canSend: ({ blank, over }) => !over && (!blank || flag.get() + files > 0),
  })
  expect(ed.sendable.get()).toBe(false)
  type(ed, 'ab')
  expect(ed.sendable.get()).toBe(true)
  type(ed, 'cd')
  expect(ed.sendable.get()).toBe(false) // over
  ed.clear()
  expect(ed.sendable.get()).toBe(false)
  flag.set(1) // a signal canSend reads (an upload list): sendable follows it too
  expect(ed.sendable.get()).toBe(true)
  const plain = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json' })
  type(plain, 'x')
  expect(plain.sendable.get()).toBe(false) // no onSend: nothing to send
})
test('#1415: the field keeps white-space: pre-wrap itself, so a space typed after a mark is stored as typed', () => {
  const { view } = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html' })
  expect(view.dom.style.whiteSpace).toBe('pre-wrap')
})

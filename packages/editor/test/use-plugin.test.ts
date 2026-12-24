// @vitest-environment happy-dom
// #1515: definePlugin() and editor.use(): the editor's events by name (keys with keymap names and the IME guard, a
// change told apart, focus, blur, paste, drop, click, hover, decorations, mount), an explicit priority, and the raw
// PluginSpec path still there.
import { afterEach, expect, test, vi } from 'vitest'
import { Decoration, DecorationSet, TextSelection } from '../src/pm.ts'
import { createEditor } from './editors.ts'
import type { Editor } from '../src/core/editor.ts'
import { defineExtension } from '../src/core/extension.ts'
import { definePlugin } from '../src/core/plugin.ts'
import { composerExtensions } from '../src/extensions/composer.ts'

afterEach(() => { document.body.innerHTML = '' })
const make = (extra: Parameters<typeof createEditor>[0]['extensions'] = [], onSend = vi.fn()) => {
  const element = document.createElement('div')
  document.body.append(element)
  return createEditor({ element, extensions: [...composerExtensions(), ...extra], format: 'html', value: '<p>hello world</p>', onSend })
}
const key = (ed: Editor, k: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
  ed.view.dom.dispatchEvent(event)
  return event
}

test('keys: keymap names, the editor given, true takes the key; not while an input method composes', () => {
  const ed = make()
  const link = vi.fn((_ed: Editor) => true)
  ed.use(definePlugin({ keys: { 'Mod-k': link } }))
  expect(key(ed, 'k', { ctrlKey: true }).defaultPrevented).toBe(true)
  expect(link).toHaveBeenCalledWith(ed)
  expect(key(ed, 'k', { ctrlKey: true, keyCode: 229 } as KeyboardEventInit).defaultPrevented).toBe(false)
  expect(link).toHaveBeenCalledTimes(1)
})

test('keys come before the editor\'s Enter; off() removes the plugin', () => {
  const onSend = vi.fn()
  const ed = make([], onSend)
  const off = ed.use(definePlugin({ keys: { Enter: () => true } }))
  key(ed, 'Enter')
  expect(onSend).not.toHaveBeenCalled()
  off()
  key(ed, 'Enter')
  expect(onSend).toHaveBeenCalledTimes(1)
})

test('priority: two plugins binding one key run in the order used; after-editor comes after the editor\'s Enter', () => {
  const onSend = vi.fn()
  const ed = make([], onSend)
  const seen: string[] = []
  ed.use(definePlugin({ keys: { 'Mod-b': () => (seen.push('first'), false) } }))
  ed.use(definePlugin({ keys: { 'Mod-b': () => (seen.push('second'), true) } }))
  key(ed, 'b', { ctrlKey: true })
  expect(seen).toEqual(['first', 'second'])
  const late = vi.fn(() => true)
  ed.use(definePlugin({ priority: 'after-editor', keys: { Enter: late } }))
  key(ed, 'Enter')
  expect(onSend).toHaveBeenCalledTimes(1)
  expect(late).not.toHaveBeenCalled()
})

test('change: once per transaction, the document, the selection and the stored marks told apart', () => {
  const ed = make()
  const change = vi.fn()
  ed.use(definePlugin({ change }))
  ed.view.dispatch(ed.view.state.tr.insertText('!', 1))
  expect(change).toHaveBeenCalledTimes(1)
  expect(change.mock.calls[0]![1]).toMatchObject({ doc: true, selection: true, marks: false })
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 3)))
  expect(change.mock.calls[1]![1]).toMatchObject({ doc: false, selection: true, marks: false })
  ed.view.dispatch(ed.view.state.tr.addStoredMark(ed.schema.marks.strong!.create()))
  expect(change.mock.calls[2]![1]).toMatchObject({ doc: false, selection: false, marks: true })
  expect(change).toHaveBeenCalledTimes(3)
  expect(change.mock.calls[2]![1].state).toBe(ed.view.state)
})

test('focus and blur, with the editor', () => {
  const ed = make()
  const focus = vi.fn(), blur = vi.fn()
  ed.use(definePlugin({ focus, blur }))
  ed.view.dom.dispatchEvent(new FocusEvent('focus'))
  ed.view.dom.dispatchEvent(new FocusEvent('blur'))
  expect(focus.mock.calls[0]![0]).toBe(ed)
  expect(blur.mock.calls[0]![0]).toBe(ed)
  expect(blur.mock.calls[0]![1]).toBeInstanceOf(FocusEvent)
})

test('paste: the text, the HTML and the files; true takes it', () => {
  const ed = make()
  const paste = vi.fn(() => true)
  ed.use(definePlugin({ paste }))
  const data = new DataTransfer()
  data.setData('text/plain', 'plain')
  data.setData('text/html', '<b>plain</b>')
  const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
  ed.view.dom.dispatchEvent(event)
  expect(paste).toHaveBeenCalledTimes(1)
  expect((paste.mock.calls[0] as unknown[])[1]).toMatchObject({ text: 'plain', html: '<b>plain</b>', files: [] })
  expect(ed.view.state.doc.textContent).toBe('hello world')
})

test('mount: called with the editor once the plugin is in; its cleanup when it goes', () => {
  const ed = make()
  const cleanup = vi.fn()
  const mount = vi.fn(() => cleanup)
  const off = ed.use(definePlugin({ mount }))
  expect(mount).toHaveBeenCalledWith(ed)
  off()
  expect(cleanup).toHaveBeenCalledTimes(1)
})

test('decorations, from the state', () => {
  const ed = make()
  ed.use(definePlugin({ decorations: (state) => DecorationSet.create(state.doc, [Decoration.inline(1, 6, { class: 'hit' })]) }))
  expect(ed.view.dom.querySelector('.hit')?.textContent).toBe('hello')
})

test('click: the position and the node there; hover: the top-level block under the pointer, once per block', () => {
  const ed = make()
  const click = vi.fn(() => false)
  const hover = vi.fn()
  ed.use(definePlugin({ click, hover }))
  ed.view.posAtCoords = () => ({ pos: 3, inside: 1, affinity: 0 })
  ed.view.someProp('handleClick', (f) => f(ed.view, 3, new MouseEvent('click')))
  expect((click.mock.calls[0] as unknown[])[1]).toMatchObject({ pos: 3 })
  ed.view.dom.dispatchEvent(new MouseEvent('mousemove', { clientX: 5, clientY: 5, bubbles: true }))
  ed.view.dom.dispatchEvent(new MouseEvent('mousemove', { clientX: 6, clientY: 5, bubbles: true }))
  expect(hover).toHaveBeenCalledTimes(1)
  expect((hover.mock.calls[0] as unknown[])[1]).toMatchObject({ pos: 0, block: { pos: 0 } })
  ed.view.dom.dispatchEvent(new MouseEvent('mouseleave'))
  expect((hover.mock.calls[1] as unknown[])[1]).toMatchObject({ block: null })
})

test('the raw PluginSpec still passes through, and an extension takes the same object in use', () => {
  const view = vi.fn()
  const ed = make([defineExtension({ name: 'x', use: [definePlugin({ keys: { 'Mod-j': () => (view(), true) }, plugin: { props: { attributes: { 'data-raw': '1' } } } })] })])
  key(ed, 'j', { ctrlKey: true })
  expect(view).toHaveBeenCalledTimes(1)
  expect(ed.view.dom.getAttribute('data-raw')).toBe('1')
})

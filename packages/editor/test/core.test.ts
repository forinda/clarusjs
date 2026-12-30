// @vitest-environment happy-dom
// #2074 P1: the framework-free core. createEditorCore() is the editor without clarusjs signals: a snapshot store
// (get/subscribe, for any framework's reactivity) and events (on/off), with the same commands and send. createEditor()
// is the same editor with its signals, built over the core.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { build } from 'vite'
import { composerExtensions } from '../src/extensions/composer.ts'
import { createEditorCore, type EditorCore } from '../src/core/core.ts'
import { createEditor } from './editors.ts'

const made: EditorCore[] = []
afterEach(() => {
  for (const ed of made.splice(0)) ed.destroy()
  document.body.innerHTML = ''
})
const mount = () => { const el = document.createElement('div'); document.body.append(el); return el }
const core = (options: Partial<Parameters<typeof createEditorCore>[0]> = {}) => {
  const ed = createEditorCore({ element: mount(), extensions: composerExtensions(), format: 'html', ...options })
  made.push(ed)
  return ed
}
const type = (ed: EditorCore, text: string) => ed.view.dispatch(ed.view.state.tr.insertText(text))

test('get() is a snapshot of the editor, the same object until something changes', () => {
  const ed = core({ maxLength: 3, value: '<p>hi</p>', onSend: () => {} })
  const first = ed.get()
  expect(first).toMatchObject({ value: '<p>hi</p>', length: 2, over: false, editable: true, sendable: true })
  expect(first.state).toBe(ed.view.state)
  expect(ed.get()).toBe(first)
  type(ed, 'yo')
  const next = ed.get()
  expect(next).not.toBe(first)
  expect(next).toMatchObject({ value: '<p>yohi</p>', length: 4, over: true, sendable: false })
})

test('subscribe() is called after each change, until its return is called', () => {
  const ed = core()
  const seen: string[] = []
  const off = ed.subscribe(() => seen.push(String(ed.get().value)))
  type(ed, 'a')
  ed.setEditable(false)
  off()
  type(ed, 'b')
  expect(seen).toEqual(['<p>a</p>', '<p>a</p>'])
  expect(ed.get().editable).toBe(false)
})

test('events: transaction on each, update when the document changes, selectionUpdate when only the selection does', () => {
  const ed = core({ value: '<p>hello</p>' })
  const log: string[] = []
  ed.on('transaction', ({ docChanged }) => log.push(`transaction ${docChanged}`))
  const offUpdate = ed.on('update', ({ value }) => log.push(`update ${String(value)}`))
  ed.on('selectionUpdate', ({ state }) => log.push(`selection ${state.selection.from}`))
  type(ed, '!')
  ed.select(4)
  offUpdate()
  type(ed, '?')
  expect(log).toEqual(['transaction true', 'update <p>!hello</p>', 'transaction false', 'selection 4', 'transaction true'])
})

test('off() removes a listener; send and files are events too, and destroy is the last', () => {
  const onSend = vi.fn()
  const onFiles = vi.fn()
  const ed = core({ onSend, onFiles })
  const sent = vi.fn()
  const files = vi.fn()
  const gone = vi.fn()
  const never = vi.fn()
  ed.on('send', sent)
  ed.on('files', files)
  ed.on('destroy', gone)
  ed.on('update', never)
  ed.off('update', never)
  type(ed, 'hi')
  expect(ed.send()).toBe(true)
  expect(onSend).toHaveBeenCalledWith('<p>hi</p>')
  expect(sent).toHaveBeenCalledWith({ value: '<p>hi</p>' })
  expect(ed.get().value).toBe('<p></p>')
  const file = new File(['x'], 'a.txt')
  const paste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
  Object.defineProperty(paste, 'clipboardData', { value: { files: [file], getData: () => '', types: ['Files'] } })
  ed.view.dom.dispatchEvent(paste)
  expect(files).toHaveBeenCalledWith({ files: [file] })
  ed.destroy()
  made.splice(made.indexOf(ed), 1)
  expect(gone).toHaveBeenCalledTimes(1)
  expect(never).not.toHaveBeenCalled()
})

test('focus and blur are events', () => {
  const ed = core()
  const log: string[] = []
  ed.on('focus', ({ event }) => log.push(`focus ${event.type}`))
  ed.on('blur', ({ event }) => log.push(`blur ${event.type}`))
  ed.view.dom.dispatchEvent(new FocusEvent('focus'))
  ed.view.dom.dispatchEvent(new FocusEvent('blur'))
  expect(log).toEqual(['focus focus', 'blur blur'])
})

test('setValue() replaces the document without an undo step; setEditable() stops commands', () => {
  const ed = core({ value: '<p>one</p>' })
  ed.setValue('<p>two</p>')
  expect(ed.get().value).toBe('<p>two</p>')
  expect(ed.run('undo')).toBe(false)
  ed.setEditable(false)
  expect(ed.view.dom.getAttribute('aria-readonly')).toBe('true')
  expect(ed.run('bold')).toBe(false)
  ed.setEditable(true)
  expect(ed.view.dom.hasAttribute('aria-readonly')).toBe(false)
})

test('createEditor() is the core with signals: the same store and events, kept in step with its signals', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html' })
  const updates: unknown[] = []
  ed.on('update', ({ value }) => updates.push(value))
  ed.view.dispatch(ed.view.state.tr.insertText('hi'))
  expect(updates).toEqual(['<p>hi</p>'])
  expect(ed.get().value).toBe(ed.value.get())
  ed.value.set('<p>set</p>')
  expect(ed.get().value).toBe('<p>set</p>')
  ed.editable.set(false)
  expect(ed.get().editable).toBe(false)
  ed.setEditable(true)
  expect(ed.editable.get()).toBe(true)
})

test('a page that imports only the core bundles none of the clarusjs runtime but its attribute checks', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-editor-core-'))
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../../clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/editor'), 'junction')
  writeFileSync(resolve(root, 'main.js'), "import { createEditorCore } from '@clarusjs/editor/core'\nimport { composerExtensions } from '@clarusjs/editor/extensions'\nexport const make = (element) => createEditorCore({ element, extensions: composerExtensions(), format: 'json' })\n")
  const out = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, lib: { entry: resolve(root, 'main.js'), formats: ['es'] }, rollupOptions: { external: [] } } })
  const chunks = [out].flat().flatMap((o) => ('output' in o ? o.output : [])).filter((c) => c.type === 'chunk')
  const runtime = chunks.flatMap((c) => c.moduleIds).filter((id) => /clarusjs[\\/](src|dist)[\\/]runtime[\\/]/.test(id)).map((id) => id.replace(/.*[\\/]runtime[\\/]/, ''))
  expect(runtime.filter((m) => !/^(index|attrs)\.(ts|js)$/.test(m))).toEqual([])
}, 120_000)

// #2112 review
test('an effect that sets the value back while the editor changes: the document follows it (the snapshot is fresh)', async () => {
  const { effect } = await import('clarusjs/runtime')
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html', value: '<p>ok</p>' })
  const stop = effect(() => { if (String(ed.value.get()).includes('X')) ed.value.set('<p>ok</p>') })
  const updates: unknown[] = []
  const states: string[] = []
  ed.on('update', ({ value }) => updates.push(value))
  ed.on('transaction', ({ state }) => states.push(state.doc.textContent))
  ed.view.dispatch(ed.view.state.tr.insertText('X', 1))
  stop()
  // the effect's change is told after the one it came from: the last event is the final state
  expect(updates).toEqual(['<p>Xok</p>', '<p>ok</p>'])
  expect(states).toEqual(['Xok', 'ok'])
  expect(ed.value.get()).toBe('<p>ok</p>')
  expect(ed.get().value).toBe('<p>ok</p>')
  expect(ed.view.dom.innerHTML).toContain('>ok<')
})

test('a transaction dispatched while listeners run: each event has its own state, in dispatch order', () => {
  const ed = core({ value: '<p>a</p>' })
  let once = true
  ed.subscribe(() => { if (once) { once = false; ed.setValue('<p>b</p>') } })
  const seen: { value: string; doc: string }[] = []
  ed.on('transaction', ({ state }) => seen.push({ value: String(ed.get().value), doc: state.doc.textContent }))
  const updates: unknown[] = []
  ed.on('update', ({ value }) => updates.push(value))
  ed.view.dispatch(ed.view.state.tr.insertText('x', 1))
  expect(seen.map((s) => s.doc)).toEqual(['xa', 'b'])
  expect(updates).toEqual(['<p>xa</p>', '<p>b</p>'])
  expect(ed.get().value).toBe('<p>b</p>')
})

test('a canSend that reads the editor: no recursion in get(), and createEditor() builds', () => {
  const ed = core({ onSend: () => {}, canSend: ({ editor }) => editor.get().editable && !editor.get().over })
  type(ed, 'hi')
  expect(ed.get().sendable).toBe(true)
  const first: string[] = []
  const signals = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html', onSend: () => {}, canSend: ({ editor }) => {
    if (!first.length) first.push(typeof editor.length?.get)
    return editor.length.get() > 0
  } })
  // the first canSend already has the signals
  expect(first).toEqual(['function'])
  expect(signals.sendable.get()).toBe(false)
  signals.view.dispatch(signals.view.state.tr.insertText('a'))
  expect(signals.sendable.get()).toBe(true)
})

test("a plugin's change callback that sets the value: the change is told after the one it came from", async () => {
  const { definePlugin } = await import('../src/core/plugin.ts')
  const ed = core({ value: '<p>ok</p>' })
  ed.use(definePlugin<EditorCore>({ change(editor, { doc }) { if (doc && String(editor.get().value).includes('X')) editor.setValue('<p>ok</p>') } }))
  const updates: unknown[] = []
  const states: string[] = []
  ed.on('update', ({ value }) => updates.push(value))
  ed.on('transaction', ({ state }) => states.push(state.doc.textContent))
  ed.view.dispatch(ed.view.state.tr.insertText('X', 1))
  expect(updates).toEqual(['<p>Xok</p>', '<p>ok</p>'])
  expect(states).toEqual(['Xok', 'ok'])
  expect(ed.get().value).toBe('<p>ok</p>')
})

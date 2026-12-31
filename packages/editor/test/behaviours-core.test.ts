// @vitest-environment happy-dom
// #2074 P3: the behaviours run on an editor made with no framework (createEditorCore()), given the editor itself,
// following it through subscribe() and get(); and a page using them bundles no clarusjs runtime.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { TextSelection } from 'prosemirror-state'
import { build } from 'vite'
import { afterEach, expect, expectTypeOf, test, vi } from 'vitest'
import { bubble } from '../src/behaviours/bubble.ts'
import { suggestion, type SuggestionItem, type SuggestionOptions } from '../src/behaviours/suggestion.ts'
import { toolbar } from '../src/behaviours/toolbar.ts'
import { createEditorCore, type EditorCore } from '../src/core/core.ts'
import type { Editor } from '../src/core/editor.ts'
import { composerExtensions } from '../src/extensions/composer.ts'

vi.mock('@clarusjs/ui-primitives/position.js', () => ({ position: () => () => {} }))
let stops: (() => void)[] = []
afterEach(() => { stops.forEach((s) => s()); stops = []; document.body.innerHTML = ''; vi.useRealTimers() })

function core(html = '') {
  document.body.innerHTML = '<div id="ed"></div>' + html
  const ed = createEditorCore({ element: document.getElementById('ed')!, extensions: composerExtensions(), format: 'json' })
  stops.push(() => ed.destroy())
  ed.view.dispatch(ed.view.state.tr.insertText('hello'))
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1, 6)))
  return ed
}

test('toolbar() on a core editor: a click runs the command, aria-pressed and disabled follow it, read-only too', () => {
  const ed = core('<div id="bar" aria-label="Formatting"><button type="button" data-command="bold">B</button><button type="button" data-command="link">L</button></div>')
  const bar = document.getElementById('bar')!
  stops.push(toolbar(bar, { editor: ed }))
  const bold = bar.querySelector<HTMLButtonElement>('[data-command="bold"]')!
  const link = bar.querySelector<HTMLButtonElement>('[data-command="link"]')!
  expect(bold.getAttribute('aria-pressed')).toBe('false')
  bold.click()
  expect(ed.isActive('bold')).toBe(true)
  expect(bold.getAttribute('aria-pressed')).toBe('true')
  ed.setEditable(false)
  expect([bold.disabled, link.disabled]).toEqual([true, true])
  ed.setEditable(true)
  expect([bold.disabled, link.disabled]).toEqual([false, false])
})

test('bubble() on a core editor: shown at a selection while the editor has focus', () => {
  const ed = core('<div id="bubble"></div>')
  const box = document.getElementById('bubble')!
  stops.push(bubble(box, { editor: ed }))
  ed.focus()
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 2, 4)))
  expect(box.hidden).toBe(false)
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 3)))
  expect(box.hidden).toBe(true)
})

test('suggestion() on a core editor: the list opens, and pick gets that editor; none while read-only', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const ed = core('<ul id="list"></ul>')
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 6)))
  const list = document.getElementById('list')!
  const people: SuggestionItem[] = [{ id: 'u1', label: 'Mara' }]
  const pick = vi.fn((item: SuggestionItem, range: { from: number; to: number }, e: EditorCore) => { e.run('mention', item, range) })
  stops.push(suggestion(list, { editor: ed, char: '@', search: () => people, pick }))
  for (const ch of ' @ma') ed.view.dispatch(ed.view.state.tr.insertText(ch))
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(false)
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  expect(pick.mock.calls[0]![2]).toBe(ed)
  ed.setEditable(false)
  for (const ch of ' @ma') ed.view.dispatch(ed.view.state.tr.insertText(ch))
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(true)
})

test('pick() is typed by the editor given: an element gives an Editor, a core editor itself', () => {
  // type-checked by tsc, never called
  const typed = (list: HTMLElement, el: Element, ed: EditorCore) => {
    suggestion(list, { editor: el, char: '@', search: () => [], pick: (_i, _r, e) => expectTypeOf(e).toEqualTypeOf<Editor>() })
    suggestion(list, { editor: ed, char: '@', search: () => [], pick: (_i, _r, e) => expectTypeOf(e).toEqualTypeOf<EditorCore>() })
  }
  expect(typed).toBeTypeOf('function')
})

test('a page with the core and the behaviours bundles none of the clarusjs runtime but its attribute checks', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-editor-behaviours-'))
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../../clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/editor'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../../ui-primitives'), resolve(root, 'node_modules/@clarusjs/ui-primitives'), 'junction')
  writeFileSync(resolve(root, 'main.js'), [
    "import { createEditorCore } from '@clarusjs/editor/core'",
    "import { composerExtensions } from '@clarusjs/editor/extensions'",
    "import { toolbar } from '@clarusjs/editor/toolbar'",
    "import { bubble } from '@clarusjs/editor/bubble'",
    "import { suggestion } from '@clarusjs/editor/suggestion'",
    'export const make = (element, bar, box, list) => {',
    "  const editor = createEditorCore({ element, extensions: composerExtensions(), format: 'json' })",
    "  return [toolbar(bar, { editor }), bubble(box, { editor }), suggestion(list, { editor, char: '@', search: () => [], pick: () => {} })]",
    '}',
  ].join('\n'))
  const out = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, lib: { entry: resolve(root, 'main.js'), formats: ['es'] }, rollupOptions: { external: [] } } })
  const chunks = [out].flat().flatMap((o) => ('output' in o ? o.output : [])).filter((c) => c.type === 'chunk')
  const runtime = chunks.flatMap((c) => c.moduleIds).filter((id) => /clarusjs[\\/](src|dist)[\\/]runtime[\\/]/.test(id)).map((id) => id.replace(/.*[\\/]runtime[\\/]/, ''))
  expect(runtime.filter((m) => !/^(index|attrs)\.(ts|js)$/.test(m))).toEqual([])
}, 120_000)

test('a SuggestionOptions variable still type-checks', () => {
  const typed = (list: HTMLElement, options: SuggestionOptions) => suggestion(list, options)
  expect(typed).toBeTypeOf('function')
})

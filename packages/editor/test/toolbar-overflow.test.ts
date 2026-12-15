// @vitest-environment happy-dom
// #1150: toolbar({ overflow }): buttons past the toolbar's width hide, last first, into a More menu that runs the same
// commands with the same state; roving focus skips hidden buttons; the menu works by keyboard.
import { afterEach, expect, test, vi } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { composerExtensions } from '../src/extensions/composer.ts'
import { editor, editorOf } from '../src/behaviours/editor.ts'
import { toolbar } from '../src/behaviours/toolbar.ts'

vi.mock('@clarusjs/ui-primitives/position.js', () => ({ position: () => () => {} }))
let stops: (() => void)[] = []
afterEach(() => { stops.forEach((s) => s()); stops = []; document.body.innerHTML = ''; vi.unstubAllGlobals() })

function setup() {
  let resized = () => {}
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { resized = cb } observe() {} disconnect() {} })
  document.body.innerHTML = '<div id="ed"></div><div id="bar" aria-label="Formatting">'
    + '<button type="button" data-command="bold" aria-label="Bold">B</button><button type="button" data-command="italic" aria-label="Italic">I</button>'
    + '<span role="separator"></span>'
    + '<button type="button" data-command="code" aria-label="Code">C</button><button type="button" data-command="codeBlock" aria-label="Code block">{}</button></div>'
  const el = document.getElementById('ed')!
  stops.push(editor(el, { extensions: composerExtensions(), format: 'json' }))
  const bar = document.getElementById('bar')!
  let width = 100
  Object.defineProperty(bar, 'clientWidth', { get: () => width })
  for (const b of bar.querySelectorAll('button')) Object.defineProperty(b, 'offsetWidth', { get: () => (b.hidden ? 0 : 30) })
  stops.push(toolbar(bar, { editor: el, overflow: { label: 'More' } }))
  const more = bar.querySelector<HTMLButtonElement>('[data-part="tool-more"]')!
  Object.defineProperty(more, 'offsetWidth', { get: () => (more.hidden ? 0 : 30) })
  const ed = editorOf(el)!
  ed.view.dispatch(ed.view.state.tr.insertText('hello'))
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1, 6)))
  const fit = (w: number) => { width = w; resized() }
  fit(100)
  const menu = bar.querySelector<HTMLElement>('[role="menu"]')!
  const tool = (c: string) => bar.querySelector<HTMLButtonElement>(`button[data-command="${c}"]:not([role])`)!
  return { ed, bar, more, menu, tool, fit }
}
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

test('what doesn\'t fit hides, last first, into the More menu, with its state; the separator before it goes too', () => {
  const { bar, more, menu, tool, fit } = setup()
  expect(['bold', 'italic', 'code', 'codeBlock'].map((c) => tool(c).hidden)).toEqual([false, false, true, true])
  expect(bar.querySelector<HTMLElement>('[role="separator"]')!.hidden).toBe(true)
  expect(more.hidden).toBe(false)
  expect(more.getAttribute('aria-label')).toBe('More')
  expect(more.getAttribute('aria-haspopup')).toBe('menu')
  const items = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]')]
  expect(items.map((i) => [i.textContent, i.dataset.command, i.getAttribute('aria-checked')])).toEqual([['Code', 'code', 'false'], ['Code block', 'codeBlock', 'false']])
  fit(200)
  expect(['bold', 'italic', 'code', 'codeBlock'].map((c) => tool(c).hidden)).toEqual([false, false, false, false])
  expect(more.hidden).toBe(true)
  expect(menu.querySelectorAll('[role^="menuitem"]').length).toBe(0)
})

test('roving focus skips hidden buttons; the menu opens by keyboard, runs a command, and Escape closes it', () => {
  const { ed, more, menu, tool } = setup()
  tool('italic').focus()
  key(tool('italic'), 'ArrowRight')
  expect(document.activeElement).toBe(more)
  key(more, 'ArrowDown')
  expect(menu.hidden).toBe(false)
  expect(more.getAttribute('aria-expanded')).toBe('true')
  expect(document.activeElement?.textContent).toBe('Code')
  key(document.activeElement!, 'ArrowDown')
  expect(document.activeElement?.textContent).toBe('Code block')
  key(document.activeElement!, 'Escape')
  expect(menu.hidden).toBe(true)
  expect(document.activeElement).toBe(more)
  more.click()
  menu.querySelector<HTMLButtonElement>('[data-command="code"]')!.click()
  expect(ed.active('code')).toBe(true)
  expect(menu.hidden).toBe(true)
  expect(menu.querySelector('[data-command="code"]')!.getAttribute('aria-checked')).toBe('true')
})

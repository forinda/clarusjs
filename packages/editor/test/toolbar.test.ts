// @vitest-environment happy-dom
// The toolbar behaviour: buttons named by data-command run that command on the editor; aria-pressed follows what's
// active at the selection and disabled what can't run there; one tab stop, arrows between buttons.
import { afterEach, expect, test, vi } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { composerExtensions } from '../src/extensions/composer.ts'
import { editor, editorOf } from '../src/behaviours/editor.ts'
import { toolbar, type LinkRequest } from '../src/behaviours/toolbar.ts'
import { linkRange } from '../src/extensions/link.ts'
import { toggleMark } from 'prosemirror-commands'
import { defineExtension } from '../src/core/extension.ts'

let stops: (() => void)[] = []
afterEach(() => { stops.forEach((s) => s()); stops = []; document.body.innerHTML = ''; vi.unstubAllGlobals() })

function setup() {
  document.body.innerHTML = '<div id="ed"></div><div id="bar" aria-label="Formatting">'
    + '<button type="button" data-command="bold">B</button><button type="button" data-command="italic">I</button>'
    + '<button type="button" data-command="codeBlock">{}</button><button type="button" data-command="link">L</button></div>'
  const el = document.getElementById('ed')!
  stops.push(editor(el, { extensions: composerExtensions(), format: 'json' }))
  const bar = document.getElementById('bar')!
  stops.push(toolbar(bar, { editor: el }))
  const ed = editorOf(el)!
  ed.view.dispatch(ed.view.state.tr.insertText('hello'))
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1, 6)))
  const button = (c: string) => bar.querySelector<HTMLButtonElement>(`[data-command="${c}"]`)!
  return { ed, bar, button }
}

test('a toolbar with one tab stop; a click runs its command, aria-pressed follows, focus goes back', () => {
  const { ed, bar, button } = setup()
  expect(bar.getAttribute('role')).toBe('toolbar')
  expect([...bar.querySelectorAll('button')].map((b) => b.tabIndex)).toEqual([0, -1, -1, -1])
  expect(button('bold').getAttribute('aria-pressed')).toBe('false')
  button('bold').click()
  expect(ed.active('bold')).toBe(true)
  expect(button('bold').getAttribute('aria-pressed')).toBe('true')
  expect(document.activeElement).toBe(ed.view.dom)
})

test('in a code block, marks are disabled and the code block button is pressed', () => {
  const { button } = setup()
  button('codeBlock').click()
  expect(button('codeBlock').getAttribute('aria-pressed')).toBe('true')
  expect(button('bold').disabled).toBe(true)
  button('codeBlock').click()
  expect(button('bold').disabled).toBe(false)
})

test('link asks for the address, refuses an unsafe one, and unlinks when pressed', () => {
  const { ed, button } = setup()
  vi.stubGlobal('prompt', () => 'javascript:alert(1)')
  button('link').click()
  expect(ed.active('link')).toBe(false)
  vi.stubGlobal('prompt', () => 'https://clarusjs.com')
  button('link').click()
  expect(button('link').getAttribute('aria-pressed')).toBe('true')
  button('link').click()
  expect(ed.active('link')).toBe(false)
})

test('review: tools that start disabled (as <editor-tool> renders them) get a Tab stop once the toolbar enables them', () => {
  document.body.innerHTML = '<div id="ed"></div><div id="bar"><button type="button" data-command="bold" disabled>B</button><button type="button" data-command="italic" disabled>I</button></div>'
  const el = document.getElementById('ed')!
  stops.push(editor(el, { extensions: composerExtensions(), format: 'json' }))
  stops.push(toolbar(document.getElementById('bar')!, { editor: el }))
  expect([...document.querySelectorAll('#bar button')].map((b) => (b as HTMLButtonElement).tabIndex)).toEqual([0, -1])
})

// #1148: a button's data-args (JSON) go to run, can and active
test('a button with data-args runs, disables and shows as pressed with its arguments', () => {
  const size = defineExtension({
    name: 'size',
    requires: ['base'],
    marks: { size: { attrs: { level: { default: 1 } }, parseDOM: [{ tag: 'span[data-size]' }], render: (m) => ['span', { 'data-size': m.attrs.level }, 0] } },
    commands: (schema) => ({ size: (level: number) => (level > 3 ? () => false : toggleMark(schema.marks.size!, { level })) }),
    // the mark at the selection's start, of that level
    active: (schema) => ({ size: (state, level?: number) => (state.doc.nodeAt(state.selection.from)?.marks ?? []).some((m) => m.type === schema.marks.size && (level === undefined || m.attrs.level === level)) }),
  })
  document.body.innerHTML = '<div id="ed"></div><div id="bar" aria-label="Size">'
    + '<button type="button" data-command="size" data-args="[2]">2</button><button type="button" data-command="size" data-args="[3]">3</button>'
    + '<button type="button" data-command="size" data-args="[9]">9</button><button type="button" data-command="size" data-args="[2">bad</button></div>'
  const el = document.getElementById('ed')!
  stops.push(editor(el, { extensions: [...composerExtensions(), size], format: 'json' }))
  stops.push(toolbar(document.getElementById('bar')!, { editor: el }))
  const ed = editorOf(el)!
  ed.view.dispatch(ed.view.state.tr.insertText('hello'))
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1, 6)))
  const [two, three, nine, bad] = [...document.querySelectorAll<HTMLButtonElement>('#bar button')]
  expect([two!.disabled, three!.disabled, nine!.disabled, bad!.disabled]).toEqual([false, false, true, true]) // can(size, 9) is false; bad JSON can't run
  two!.click()
  expect(ed.active('size', 2)).toBe(true)
  expect([two!.getAttribute('aria-pressed'), three!.getAttribute('aria-pressed')]).toEqual(['true', 'false'])
})

// #1149: onLink replaces the prompt: the link's href and range, kept while the app's own field has focus; Mod-k too
test('onLink gets the selection or the link at the caret, and applies, removes or cancels against that range', () => {
  document.body.innerHTML = '<div id="ed"></div><div id="bar" aria-label="Formatting"><button type="button" data-command="link">L</button></div><input id="field">'
  const el = document.getElementById('ed')!
  stops.push(editor(el, { extensions: composerExtensions(), format: 'json' }))
  const requests: LinkRequest[] = []
  stops.push(toolbar(document.getElementById('bar')!, { editor: el, onLink: (r) => requests.push(r) }))
  const ed = editorOf(el)!
  const prompt = vi.fn()
  vi.stubGlobal('prompt', prompt)
  ed.view.dispatch(ed.view.state.tr.insertText('hello world'))
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1, 6)))
  document.querySelector<HTMLButtonElement>('[data-command="link"]')!.click()
  expect(prompt).not.toHaveBeenCalled()
  expect(requests[0]).toMatchObject({ href: '', from: 1, to: 6 })
  expect(requests[0]!.button).toBe(document.querySelector('[data-command="link"]'))
  // the app's field takes focus and the selection moves; apply still links what was selected, and focus comes back
  document.getElementById('field')!.focus()
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 9)))
  expect(requests[0]!.apply('javascript:alert(1)')).toBe(false)
  expect(requests[0]!.apply('https://clarusjs.com')).toBe(true)
  expect(linkRange(ed.view.state, 3)).toEqual({ from: 1, to: 6, href: 'https://clarusjs.com' })
  expect(document.activeElement).toBe(ed.view.dom)

  // a caret in the link, by Mod-k: the whole link and its href
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 3)))
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))
  expect(requests[1]).toMatchObject({ href: 'https://clarusjs.com', from: 1, to: 6, button: null })
  requests[1]!.apply('https://clarusjs.com/guide') // a new address for the whole link
  expect(linkRange(ed.view.state, 3)?.href).toBe('https://clarusjs.com/guide')
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 3)))
  document.querySelector<HTMLButtonElement>('[data-command="link"]')!.click()
  requests[2]!.remove()
  expect(linkRange(ed.view.state, 3)).toBeNull()
  // cancel: the selection as it was when asked
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 7, 12)))
  document.querySelector<HTMLButtonElement>('[data-command="link"]')!.click()
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1)))
  requests[3]!.cancel()
  expect([ed.view.state.selection.from, ed.view.state.selection.to]).toEqual([7, 12])
})

test('without onLink, Mod-k is the link button: the prompt', () => {
  const { ed } = setup()
  vi.stubGlobal('prompt', () => 'https://clarusjs.com')
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }))
  expect(ed.active('link')).toBe(true)
})
test('#1141: while the editor is read-only every button is disabled, link too; editable again, they follow the selection', () => {
  const { ed, button } = setup()
  ed.editable.set(false)
  expect(['bold', 'italic', 'codeBlock', 'link'].map((c) => button(c).disabled)).toEqual([true, true, true, true])
  ed.editable.set(true)
  expect(['bold', 'italic', 'codeBlock', 'link'].map((c) => button(c).disabled)).toEqual([false, false, false, false])
})

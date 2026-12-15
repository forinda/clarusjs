// @vitest-environment happy-dom
// #1146: ghostText(): after a pause, suggest()'s continuation shows at the caret (data-part="ghost"), never in the value;
// Tab accepts, Escape dismisses, typing or moving dismisses; an open list's own Tab wins; a hint for screen readers.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { createEditor } from '../src/core/editor.ts'
import { base } from '../src/extensions/base.ts'
import { history } from '../src/extensions/history.ts'
import { ghostText } from '../src/extensions/ghost-text.ts'

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })
function make(suggest: (before: string, signal: AbortSignal) => Promise<string> | AsyncIterable<string>) {
  const el = document.createElement('div')
  document.body.append(el)
  const ed = createEditor({ element: el, extensions: [base, ghostText({ suggest, delay: 300 }), history], format: 'html', value: '' })
  const type = (text: string) => ed.view.dispatch(ed.view.state.tr.insertText(text))
  const key = (k: string) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); ed.view.dom.dispatchEvent(e); return e.defaultPrevented }
  const ghost = () => ed.view.dom.querySelector('[data-part="ghost"]')?.textContent ?? null
  return { ed, type, key, ghost }
}

test('after the pause, the continuation shows at the caret and stays out of the value; Tab accepts it as typed text', async () => {
  const suggest = vi.fn(async (before: string) => (before.endsWith('Hello ') ? 'world' : ''))
  const { ed, type, key, ghost } = make(suggest)
  type('Hello ')
  await vi.advanceTimersByTimeAsync(299)
  expect(suggest).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(suggest).toHaveBeenCalledWith('Hello ', expect.any(AbortSignal))
  expect(ghost()).toBe('world')
  expect(ed.value.get()).toBe('<p>Hello </p>')
  const hint = document.getElementById(ed.view.dom.getAttribute('aria-describedby')!)
  expect(hint?.textContent).toBe('Suggestion: world. Tab to accept, Escape to dismiss.')
  expect(key('Tab')).toBe(true)
  expect(ed.value.get()).toBe('<p>Hello world</p>')
  expect(ghost()).toBeNull()
  expect(ed.view.dom.hasAttribute('aria-describedby')).toBe(false)
})

test('Escape dismisses; typing on dismisses and aborts the pending request; moving the caret dismisses', async () => {
  const signals: AbortSignal[] = []
  const { ed, type, key, ghost } = make((_, signal) => { signals.push(signal); return Promise.resolve('more') })
  type('a')
  await vi.advanceTimersByTimeAsync(300)
  expect(ghost()).toBe('more')
  expect(key('Escape')).toBe(true)
  expect(ghost()).toBeNull()
  expect(key('Tab')).toBe(false) // nothing to accept: Tab is the page's
  type('b')
  await vi.advanceTimersByTimeAsync(300)
  expect(ghost()).toBe('more')
  type('c')
  expect(ghost()).toBeNull()
  expect(signals[1]!.aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(300)
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1)))
  expect(ghost()).toBeNull()
})

test('a stream shows as it comes; an open list\'s own Tab (a plugin added later) wins', async () => {
  async function* stream() { yield 'one'; yield ' two' }
  const { ed, type, key, ghost } = make(() => stream())
  type('x')
  await vi.advanceTimersByTimeAsync(300)
  expect(ghost()).toBe('one two')
  ed.addPlugin({ props: { handleKeyDown: (_, e) => e.key === 'Tab' } })
  key('Tab')
  expect(ed.value.get()).toBe('<p>x</p>')
  expect(ed.run('acceptGhost')).toBe(true)
  expect(ed.value.get()).toBe('<p>xone two</p>')
})

// @vitest-environment happy-dom
// #1147: propose(): a pending change over a range, shown as a word diff (data-part="diff-delete" / "diff-insert"),
// read-only while pending, the value the original until accept (one undo step); reject restores the selection.
import { afterEach, expect, test } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { createEditor, type Editor } from '../src/core/editor.ts'
import { base } from '../src/extensions/base.ts'
import { history } from '../src/extensions/history.ts'
import { pendingChanges, propose } from '../src/extensions/pending-change.ts'

// each view destroyed: a live one's selection timer would fire after the DOM is gone (document is not defined)
const editors: Editor[] = []
afterEach(() => {
  for (const ed of editors.splice(0)) ed.destroy()
  document.body.innerHTML = ''
})
function make() {
  const el = document.createElement('div')
  document.body.append(el)
  const ed = createEditor({ element: el, extensions: [base, pendingChanges, history], format: 'html', value: '<p>The quick brown fox jumps</p>' })
  editors.push(ed)
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 5, 20))) // "quick brown fox"
  const parts = (p: string) => [...ed.view.dom.querySelectorAll(`[data-part="${p}"]`)].map((e) => e.textContent)
  const key = (k: string, mod = false) => ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: mod, bubbles: true, cancelable: true }))
  return { ed, parts, key }
}

test('a word diff over the range, read-only while pending, the value unchanged; accept is one undo step', async () => {
  const { ed, parts } = make()
  const change = propose(ed, { from: 5, to: 20 }, 'quick red fox')
  await change.done
  expect(parts('diff-delete')).toEqual(['brown'])
  expect(parts('diff-insert')).toEqual(['red'])
  expect(ed.value.get()).toBe('<p>The quick brown fox jumps</p>')
  expect(ed.view.editable).toBe(false)
  expect(change.accept()).toBe(true)
  expect(ed.value.get()).toBe('<p>The quick red fox jumps</p>')
  expect(ed.view.editable).toBe(true)
  expect(parts('diff-insert')).toEqual([])
  ed.run('undo')
  expect(ed.value.get()).toBe('<p>The quick brown fox jumps</p>')
})

test('a stream re-renders as it comes; Escape rejects and restores the selection; Mod-Enter accepts', async () => {
  const { ed, parts, key } = make()
  let push!: (s: string) => void
  let end!: () => void
  async function* stream() {
    yield 'slow'
    yield await new Promise<string>((r) => { push = r })
    await new Promise<void>((r) => { end = r })
  }
  const change = propose(ed, { from: 5, to: 20 }, stream())
  await Promise.resolve(); await Promise.resolve()
  expect(parts('diff-insert').join('')).toBe('slow')
  push(' grey fox')
  await new Promise((r) => setTimeout(r))
  expect(parts('diff-insert')).toEqual(['slow grey'])
  expect(parts('diff-delete')).toEqual(['quick brown'])
  end()
  await change.done
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1)))
  key('Escape')
  expect(ed.view.editable).toBe(true)
  expect(ed.value.get()).toBe('<p>The quick brown fox jumps</p>')
  expect([ed.view.state.selection.from, ed.view.state.selection.to]).toEqual([5, 20])
  const again = propose(ed, { from: 5, to: 20 }, 'quick fox')
  await again.done
  key('Enter', true)
  expect(ed.value.get()).toBe('<p>The quick fox jumps</p>')
})

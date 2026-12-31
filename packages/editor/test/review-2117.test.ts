// @vitest-environment happy-dom
// #2117 review: on an element's editor (clarusjs signals), the behaviours still follow the app's signals that their
// callbacks read, as their effects did; and the utility-typed options keep an Editor for pick.
import { state } from 'clarusjs/runtime'
import { TextSelection } from 'prosemirror-state'
import { afterEach, expect, expectTypeOf, test, vi } from 'vitest'
import { bubble } from '../src/behaviours/bubble.ts'
import { editor, editorOf } from '../src/behaviours/editor.ts'
import type { suggestion } from '../src/behaviours/suggestion.ts'
import type { Editor } from '../src/core/editor.ts'
import { composerExtensions } from '../src/extensions/composer.ts'

vi.mock('@clarusjs/ui-primitives/position.js', () => ({ position: () => () => {} }))
let stops: (() => void)[] = []
afterEach(() => { stops.forEach((s) => s()); stops = []; document.body.innerHTML = '' })

test('a bubble on an element\'s editor hides when a signal its show() reads turns false', () => {
  document.body.innerHTML = '<div id="ed"></div><div id="bubble"></div>'
  const el = document.getElementById('ed')!
  stops.push(editor(el, { extensions: composerExtensions(), format: 'json' }))
  const ed = editorOf(el)!
  const allowed = state(true)
  const box = document.getElementById('bubble')!
  stops.push(bubble(box, { editor: el, show: (s) => allowed.get() && !s.selection.empty }))
  ed.view.dispatch(ed.view.state.tr.insertText('hello'))
  ed.focus()
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1, 4)))
  expect(box.hidden).toBe(false)
  allowed.set(false)
  expect(box.hidden).toBe(true)
})

test('Parameters<typeof suggestion>[1] gives pick an Editor, as before', () => {
  type Options = Parameters<typeof suggestion>[1]
  expectTypeOf<Parameters<Options['pick']>[2]>().toEqualTypeOf<Editor>()
})

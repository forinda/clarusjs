// @vitest-environment happy-dom
// #1157: the recipes in /guide/editor-composer#extending-the-editor, run as written: a decoration plugin, a node view,
// a key through addPlugin (ahead of the editor's own Enter), and a toolbar state read from editor.state.
import { effect } from 'clarusjs/runtime'
import { afterEach, expect, test, vi } from 'vitest'
import { Decoration, DecorationSet, Plugin, TextSelection, type NodeViewConstructor } from '../src/pm.ts'
import { createEditor } from '../src/core/editor.ts'
import { defineExtension } from '../src/core/extension.ts'
import { composerExtensions } from '../src/extensions/composer.ts'

afterEach(() => { document.body.innerHTML = '' })
const mount = () => { const el = document.createElement('div'); document.body.append(el); return el }

// recipe: decorations (here, every "TODO" highlighted), from an extension's plugins
const todos = defineExtension({
  name: 'todos',
  plugins: () => [new Plugin({
    props: {
      decorations(state) {
        const found: Decoration[] = []
        state.doc.descendants((node, pos) => {
          if (!node.isText) return
          for (const m of node.text!.matchAll(/TODO/g)) found.push(Decoration.inline(pos + m.index, pos + m.index + 4, { class: 'todo' }))
        })
        return DecorationSet.create(state.doc, found)
      },
    },
  })],
})

// recipe: a node view (a checkbox the document's checked attribute follows)
const checkbox: NodeViewConstructor = (node, view, getPos) => {
  const dom = document.createElement('input')
  dom.type = 'checkbox'
  dom.checked = node.attrs.checked
  dom.addEventListener('change', () => view.dispatch(view.state.tr.setNodeAttribute(getPos()!, 'checked', dom.checked)))
  return { dom }
}
const tasks = defineExtension({
  name: 'tasks',
  nodes: { check: { group: 'inline', inline: true, atom: true, attrs: { checked: { default: false } }, parseDOM: [{ tag: 'input[type=checkbox]', getAttrs: (d) => ({ checked: (d as HTMLInputElement).hasAttribute('checked') }) }], render: (n) => ['input', { type: 'checkbox', ...(n.attrs.checked ? { checked: '' } : {}) }] } },
  nodeViews: () => ({ check: checkbox }),
})

test('a decoration plugin from an extension', () => {
  const el = mount()
  createEditor({ element: el, extensions: [...composerExtensions(), todos], format: 'html', value: '<p>TODO: ship. Then TODO again.</p>' })
  expect([...el.querySelectorAll('.todo')].map((e) => e.textContent)).toEqual(['TODO', 'TODO'])
})

test('a node view from Extension.nodeViews: the checkbox writes its node\'s attribute', () => {
  const el = mount()
  const ed = createEditor({ element: el, extensions: [...composerExtensions(), tasks], format: 'html', value: '<p><input type="checkbox"> milk</p>' })
  const box = el.querySelector<HTMLInputElement>('input[type=checkbox]')!
  box.checked = true
  box.dispatchEvent(new Event('change'))
  expect(ed.value.get()).toBe('<p><input type="checkbox" checked=""> milk</p>')
})

test('a key through addPlugin runs before the editor\'s own (Enter sends otherwise), and removes cleanly', () => {
  const onSend = vi.fn()
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'json', onSend })
  const picked: string[] = []
  const remove = ed.addPlugin({ props: { handleKeyDown: (_view, event) => event.key === 'Enter' && (picked.push('mine'), true) } })
  ed.view.dispatch(ed.view.state.tr.insertText('hi'))
  const enter = () => ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  enter()
  expect(picked).toEqual(['mine'])
  expect(onSend).not.toHaveBeenCalled()
  remove()
  enter()
  expect(onSend).toHaveBeenCalledTimes(1)
})

test('a toolbar of your own reads editor.state', () => {
  const ed = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html', value: '<p>hello</p>' })
  const pressed: boolean[] = []
  const stop = effect(() => { ed.state.get(); pressed.push(ed.active('bold')) })
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 1, 6)))
  ed.run('bold')
  stop()
  expect(pressed).toEqual([false, false, true])
})

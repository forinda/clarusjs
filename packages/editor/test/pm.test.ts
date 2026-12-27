// @vitest-environment happy-dom
// #1139: @clarusjs/editor/pm re-exports ProseMirror, the same copies the editor runs on, so an extension needs no
// prosemirror-* of its own (a second copy breaks ProseMirror's identity checks).
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import * as pm from '../src/pm.ts'
import { createEditor } from '../src/core/editor.ts'
import { composerExtensions } from '../src/extensions/composer.ts'

test('the re-exported classes are the ones the editor uses', () => {
  const el = document.createElement('div')
  document.body.append(el)
  const ed = createEditor({ element: el, extensions: composerExtensions(), format: 'json', value: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }] } })
  expect(ed.view).toBeInstanceOf(pm.EditorView)
  expect(ed.view.state).toBeInstanceOf(pm.EditorState)
  expect(ed.view.state.selection).toBeInstanceOf(pm.Selection)
  expect(ed.view.state.plugins.every((p) => p instanceof pm.Plugin)).toBe(true)
  expect(ed.view.state.doc).toBeInstanceOf(pm.Node)
  expect(ed.view.state.doc.content).toBeInstanceOf(pm.Fragment)
  expect(ed.schema).toBeInstanceOf(pm.Schema)
  expect(ed.view.state.tr).toBeInstanceOf(pm.Transform)
  // a plugin, decorations and a node selection built from the re-exports work in the editor
  const key = new pm.PluginKey('mark-first')
  ed.addPlugin({ key, props: { decorations: (s) => pm.DecorationSet.create(s.doc, [pm.Decoration.inline(1, 2, { class: 'first' })]) } })
  expect(el.querySelector('.first')!.textContent).toBe('h')
  expect(key.get(ed.view.state)).toBeDefined()
  expect(typeof pm.toggleMark).toBe('function')
  expect(typeof pm.InputRule).toBe('function')
  expect(typeof pm.keymap).toBe('function')
  expect(typeof pm.undo).toBe('function')
  ed.destroy()
})

test('it is a package export, in development and published', () => {
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  expect(pkg.exports['./pm']).toBe('./src/pm.ts')
  expect(pkg.publishConfig.exports['./pm']).toEqual({ types: './dist/pm.d.ts', default: './dist/pm.js' })
})

test('#1514: the list commands are re-exported too, the copies the built-in lists use', async () => {
  const lists = await import('prosemirror-schema-list')
  for (const name of ['splitListItem', 'liftListItem', 'sinkListItem', 'wrapInList'] as const) expect((pm as Record<string, unknown>)[name], name).toBe(lists[name])
})

// #1859: ProseMirror's view stylesheet, through the editor package, so an app needs no prosemirror-view of its own for
// it either. A copy (an export can't point into another package), kept identical to the version the editor runs on.
test('#1859: pm.css is prosemirror-view\'s stylesheet, exported and published', () => {
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  expect(pkg.exports['./pm.css']).toBe('./src/pm.css')
  expect(pkg.publishConfig.exports['./pm.css']).toBe('./src/pm.css')
  expect(pkg.files).toContain('src/pm.css')
  const upstream = readFileSync(createRequire(import.meta.url).resolve('prosemirror-view/style/prosemirror.css'), 'utf8')
  // a prosemirror-view update that changes it fails here: copy the new file to src/pm.css
  expect(readFileSync(resolve(import.meta.dirname, '../src/pm.css'), 'utf8')).toBe(upstream)
})

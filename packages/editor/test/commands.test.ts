// @vitest-environment happy-dom
// #2074 P2: typed commands. editor.commands.bold() runs a command by name, typed from the extensions given;
// editor.chain()…run() runs several as one transaction (all or none); editor.can() asks without changing anything,
// a chain too; isActive() and getAttributes() read the selection. run(name) and can(name) stay.
import { afterEach, expect, expectTypeOf, test } from 'vitest'
import { createEditorCore, type EditorCore } from '../src/core/core.ts'
import { composerExtensions } from '../src/extensions/composer.ts'
import { bold, italic } from '../src/extensions/marks.ts'
import { link } from '../src/extensions/link.ts'
import { base } from '../src/extensions/base.ts'
import { heading } from '../src/extensions/blocks.ts'
import { history } from '../src/extensions/history.ts'
import { defineExtension, type Extension } from '../src/core/extension.ts'
import { createEditor } from './editors.ts'

const made: EditorCore<any>[] = []
afterEach(() => {
  for (const ed of made.splice(0)) ed.destroy()
  document.body.innerHTML = ''
})
const mount = () => { const el = document.createElement('div'); document.body.append(el); return el }
const make = <X extends readonly Extension<any>[]>(extensions: X, value = '<p>hello world</p>') => {
  const ed = createEditorCore({ element: mount(), extensions, format: 'html', value })
  made.push(ed)
  return ed
}
const selectAll = (ed: EditorCore<any>) => ed.select(1, ed.view.state.doc.content.size - 1)

test('commands: one function per command of the extensions given, typed by them', () => {
  const ed = make([base, bold, italic, link, history])
  selectAll(ed)
  expect(ed.commands.bold()).toBe(true)
  expect(ed.get().value).toBe('<p><strong>hello world</strong></p>')
  expect(ed.commands.link('https://clarusjs.com')).toBe(true)
  expect(ed.commands.link('javascript:alert(1)')).toBe(false)
  expect(Object.keys(ed.commands).sort()).toEqual(['bold', 'italic', 'link', 'redo', 'undo', 'unlink'])
  expectTypeOf(ed.commands.link).parameters.toEqualTypeOf<[href: string]>()
  // @ts-expect-error: no extension gives `heading`
  ed.commands.heading
  // @ts-expect-error: link takes an href
  ed.commands.link()
})

test('chain(): several commands as one transaction, focus included', () => {
  const ed = make([base, bold, italic, history])
  selectAll(ed)
  let changes = 0
  ed.on('update', () => changes++)
  expect(ed.chain().focus().bold().italic().run()).toBe(true)
  // one change to the document (focusing adds its own selection transactions)
  expect(changes).toBe(1)
  expect(ed.get().value).toBe('<p><strong><em>hello world</em></strong></p>')
  expect(document.activeElement).toBe(ed.view.dom)
  // one undo step
  ed.commands.undo()
  expect(ed.get().value).toBe('<p>hello world</p>')
  // one transaction changes the document (bold and italic run alone would be two); a focused view adds selection-only
  // ones of its own
  let steps = 0
  ed.on('transaction', ({ docChanged }) => { if (docChanged) steps++ })
  selectAll(ed)
  expect(ed.chain().bold().italic().run()).toBe(true)
  expect(steps).toBe(1)
})

test('chain(): all or none, a step that can\'t run changes nothing', () => {
  const ed = make([base, bold, link])
  ed.select(1)
  let transactions = 0
  ed.on('transaction', () => transactions++)
  // a caret: link() can't run, so nothing is dispatched
  expect(ed.chain().bold().link('https://clarusjs.com').run()).toBe(false)
  expect(transactions).toBe(0)
  expect(ed.get().value).toBe('<p>hello world</p>')
})

test('can(): a command or a chain asked without running; can(name) still answers', () => {
  const ed = make([base, bold, link])
  ed.select(1)
  expect(ed.can().bold()).toBe(true)
  expect(ed.can().link('https://clarusjs.com')).toBe(false)
  expect(ed.can('link', 'https://clarusjs.com')).toBe(false)
  selectAll(ed)
  expect(ed.can().chain().bold().link('https://clarusjs.com').run()).toBe(true)
  expect(ed.get().value).toBe('<p>hello world</p>')
  // @ts-expect-error: typed as commands are
  ed.can().nope
})

test('isActive() and getAttributes(): a mark or node at the selection, and its attributes', () => {
  const ed = make([base, link, heading()], '<h2>title</h2><p><a href="https://clarusjs.com">site</a></p>')
  ed.select(10)
  expect(ed.isActive('link')).toBe(true)
  expect(ed.getAttributes('link')).toEqual({ href: 'https://clarusjs.com' })
  expect(ed.getAttributes('heading')).toEqual({})
  ed.select(2)
  expect(ed.isActive('heading', 2)).toBe(true)
  expect(ed.isActive('heading', 3)).toBe(false)
  expect(ed.getAttributes('heading')).toEqual({ level: 2 })
  expect(ed.getAttributes('link')).toEqual({})
})

test('read-only: commands and chains don\'t run', () => {
  const ed = make([base, bold])
  selectAll(ed)
  ed.setEditable(false)
  expect(ed.commands.bold()).toBe(false)
  expect(ed.chain().bold().run()).toBe(false)
  expect(ed.can().bold()).toBe(false)
  expect(ed.get().value).toBe('<p>hello world</p>')
})

test('createEditor() has them too, typed from its extensions; an untyped list keeps run(name)', () => {
  const ed = createEditor({ element: mount(), extensions: [base, bold, italic], format: 'html', value: '<p>hi</p>' })
  ed.select(1, 3)
  expect(ed.chain().bold().italic().run()).toBe(true)
  expect(ed.value.get()).toBe('<p><strong><em>hi</em></strong></p>')
  // @ts-expect-error: not one of its extensions'
  ed.commands.link
  const loose: Extension[] = composerExtensions()
  const any = createEditor({ element: mount(), extensions: loose, format: 'html' })
  expect(any.run('bold')).toBe(true)
  // composerExtensions() and richTextExtensions() stay Extension[] (a list people add to): any name, as run(name)
  const composer = createEditor({ element: mount(), extensions: composerExtensions(), format: 'html' })
  expect(composer.commands.codeBlock).toBeTypeOf('function')
  // a list written out is typed, heading()'s level included
  const doc = createEditor({ element: mount(), extensions: [base, heading({ levels: [2, 3] })], format: 'html' })
  expectTypeOf(doc.commands.heading).parameters.toEqualTypeOf<[level?: number]>()
})

test('a custom extension made with defineExtension() is typed too', () => {
  const highlight = defineExtension({
    name: 'highlight',
    marks: { highlight: { parseDOM: [{ tag: 'mark' }], render: () => ['mark', 0] } },
    commands: (schema) => ({ highlight: (color: 'yellow' | 'green') => (state, dispatch) => {
      const { from, to, empty } = state.selection
      if (empty) return false
      dispatch?.(state.tr.addMark(from, to, schema.marks.highlight!.create()))
      return color === 'yellow' || color === 'green'
    } }),
  })
  const ed = make([base, highlight])
  selectAll(ed)
  expect(ed.commands.highlight('yellow')).toBe(true)
  expect(ed.get().value).toBe('<p><mark>hello world</mark></p>')
  // @ts-expect-error: not one of its colours
  ed.commands.highlight('red')
})

// #2114 review
test('a chain with undo or redo among other commands is refused: history state does not advance within a chain', () => {
  const ed = make([base, bold, history])
  selectAll(ed)
  ed.commands.bold()
  ed.commands.bold()
  expect(ed.chain().undo().undo().run()).toBe(false)
  expect(ed.chain().bold().undo().run()).toBe(false)
  expect(ed.chain().undo().run()).toBe(true)
  expect(ed.get().value).toBe('<p><strong>hello world</strong></p>')
})

test('can().chain() asks each command against what the ones before would leave', async () => {
  const { codeBlock } = await import('../src/extensions/code-block.ts')
  const ed = make([base, bold, codeBlock])
  selectAll(ed)
  expect(ed.can().chain().codeBlock().bold().run()).toBe(ed.chain().codeBlock().bold().run())
  expect(ed.get().value).toBe('<p>hello world</p>')
})

test('a chain whose commands only set metadata is dispatched', () => {
  const ping = defineExtension({ name: 'ping', commands: () => ({ ping: () => (state, dispatch) => { dispatch?.(state.tr.setMeta('ping', true)); return true } }) })
  const ed = make([base, ping])
  const metas: unknown[] = []
  ed.on('transaction', ({ transaction }) => metas.push(transaction.getMeta('ping')))
  expect(ed.chain().ping().run()).toBe(true)
  expect(metas).toEqual([true])
})

test('a chain made before the editor went read-only doesn\'t run', () => {
  const ed = make([base, bold])
  selectAll(ed)
  const later = ed.chain().bold()
  ed.setEditable(false)
  expect(later.run()).toBe(false)
  expect(ed.get().value).toBe('<p>hello world</p>')
})

test('getAttributes() of a selected node (an image)', async () => {
  const { image } = await import('../src/extensions/blocks.ts')
  const { NodeSelection } = await import('prosemirror-state')
  const ed = make([base, image], '<p><img src="https://clarusjs.com/a.png" alt="a"></p>')
  ed.view.dispatch(ed.view.state.tr.setSelection(NodeSelection.create(ed.view.state.doc, 1)))
  expect(ed.getAttributes('image')).toMatchObject({ src: 'https://clarusjs.com/a.png', alt: 'a' })
})

test('a chip\'s command is typed by its name', async () => {
  const { chip } = await import('../src/extensions/chip.ts')
  const variable = chip({ name: 'variable', attrs: { name: {} }, text: (a) => String(a.name) })
  const ed = make([base, bold, variable])
  expect(ed.commands.variable({ name: 'x' })).toBe(true)
  // @ts-expect-error: no such command
  ed.commands.nonexistent
})

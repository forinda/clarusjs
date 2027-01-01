// @clarusjs/editor with no framework: the core editor, and the toolbar and suggestion behaviours on markup of our own.
// Nothing here comes from clarusjs's runtime: state is read with get() and subscribe(), changes come through on().
import { createEditorCore } from '@clarusjs/editor/core'
import { composerExtensions } from '@clarusjs/editor/extensions'
import { suggestion } from '@clarusjs/editor/suggestion'
import { toolbar } from '@clarusjs/editor/toolbar'
import '@clarusjs/editor/pm.css'

const $ = (selector) => document.querySelector(selector)
const people = [
  { id: 'ada', label: 'Ada Lovelace' },
  { id: 'alan', label: 'Alan Turing' },
  { id: 'grace', label: 'Grace Hopper' },
]

const editor = createEditorCore({
  element: $('.field'),
  extensions: composerExtensions({ placeholder: 'Write a note, @ to mention' }),
  format: 'html',
  label: 'Note',
  maxLength: 280,
  onSend: (value) => {
    const li = document.createElement('li')
    li.innerHTML = value // the editor's own HTML, from its schema
    $('.sent').append(li)
  },
})

const stops = [
  toolbar($('.bar'), { editor }),
  suggestion($('.people'), {
    editor,
    char: '@',
    search: (query) => people.filter((p) => p.label.toLowerCase().includes(query.toLowerCase())),
    pick: (item, range, e) => e.run('mention', item, range),
  }),
  editor.subscribe(() => {
    const { length, over, sendable } = editor.get()
    $('.count').textContent = `${length} / 280`
    $('.count').toggleAttribute('data-over', over)
    $('.send').disabled = !sendable
  }),
]
$('.send').addEventListener('click', () => editor.send())

// for the tests: the editor's events, as an app would listen to them
window.events = []
for (const name of ['update', 'send', 'focus', 'blur']) editor.on(name, () => window.events.push(name))
window.stop = () => { stops.forEach((stop) => stop()); editor.destroy() }

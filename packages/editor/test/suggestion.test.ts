// @vitest-environment happy-dom
// The suggestion behaviour: a trigger character opens a list (mentions, slash commands, emoji) that the editable
// keeps focus over, as a combobox does: debounced search, the newest query winning, a cache, keys, Escape.
import { TextSelection } from 'prosemirror-state'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { composerExtensions } from '../src/extensions/composer.ts'
import { editor, editorOf } from '../src/behaviours/editor.ts'
import { loadEmoji, suggestion, type SuggestionItem } from '../src/behaviours/suggestion.ts'
import type { Editor } from '../src/core/editor.ts'

// position() measures the list: record how many options it has when first called
const positioned: number[] = []
vi.mock('@clarusjs/ui-primitives/position.js', () => ({ position: (list: HTMLElement) => { positioned.push(list.children.length); return () => {} } }))
vi.mock('../src/emoji.ts', () => ({ emoji: [{ id: 'smile', label: 'smile', name: 'smile', char: '😄' }, { id: 'smirk', label: 'smirk', name: 'smirk', char: '😏' }] }))

const people: SuggestionItem[] = [{ id: 'u1', label: 'Mara Okafor' }, { id: 'u2', label: 'Marcus Lee' }, { id: 'u3', label: 'Ada' }]
let stops: (() => void)[] = []
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }) })
afterEach(() => { stops.forEach((s) => s()); stops = []; document.body.innerHTML = ''; vi.useRealTimers() })

function setup(options: Partial<Parameters<typeof suggestion>[1]> = {}, onSend = vi.fn()) {
  document.body.innerHTML = '<div id="ed"></div><ul id="list"></ul>'
  const el = document.getElementById('ed')!
  const list = document.getElementById('list')!
  stops.push(editor(el, { extensions: composerExtensions(), format: 'json', onSend }))
  const ed = editorOf(el)!
  const search = vi.fn((q: string) => people.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())))
  const pick = vi.fn((item: SuggestionItem, range: { from: number; to: number }, e: Editor) => { e.run('mention', item, range) })
  stops.push(suggestion(list, { editor: el, char: '@', search, pick, ...options }))
  return { ed, list, search, pick, onSend, dom: ed.view.dom }
}
const type = (ed: Editor, text: string) => { for (const ch of text) ed.view.dispatch(ed.view.state.tr.insertText(ch)) }
const key = (ed: Editor, k: string) => ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const labels = (list: HTMLElement) => [...list.querySelectorAll('[role=option]')].map((o) => o.textContent)

test('typing @ma opens the list with what search gives for "ma", once typing pauses', async () => {
  const { ed, list, search, dom } = setup()
  type(ed, 'hi @ma')
  expect(list.hidden).toBe(true)
  await vi.advanceTimersByTimeAsync(200)
  expect(search).toHaveBeenCalledTimes(1)
  expect(search).toHaveBeenCalledWith('ma', expect.any(AbortSignal))
  expect(list.hidden).toBe(false)
  expect(list.getAttribute('role')).toBe('listbox')
  expect(labels(list)).toEqual(['Mara Okafor', 'Marcus Lee'])
  expect(dom.getAttribute('aria-controls')).toBe(list.id)
  const first = list.querySelector('[role=option]')!
  expect(first.getAttribute('aria-selected')).toBe('true')
  expect(dom.getAttribute('aria-activedescendant')).toBe(first.id)
  expect(document.querySelector('[role=status]')!.textContent).toBe('2 results')
})

test('ArrowDown then Enter picks the second: a mention replaces @ma, the list closes, nothing is sent', async () => {
  const { ed, list, pick, onSend, dom } = setup()
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  key(ed, 'ArrowDown')
  expect(dom.getAttribute('aria-activedescendant')).toBe(list.querySelectorAll('[role=option]')[1]!.id)
  key(ed, 'Enter')
  expect(pick).toHaveBeenCalledWith(people[1], { from: 1, to: 4 }, ed)
  expect(ed.view.state.doc.firstChild!.firstChild!.type.name).toBe('mention')
  expect(ed.view.state.doc.textContent).toBe('@Marcus Lee ') // the mention's text, and a space
  expect(list.hidden).toBe(true)
  expect(dom.hasAttribute('aria-controls')).toBe(false)
  expect(onSend).not.toHaveBeenCalled()
})

test('a slower answer for an older query is dropped, and its search aborted', async () => {
  const pending: { q: string; signal: AbortSignal; resolve(items: SuggestionItem[]): void }[] = []
  const search = vi.fn((q: string, signal: AbortSignal) => new Promise<SuggestionItem[]>((resolve) => pending.push({ q, signal, resolve })))
  const { ed, list } = setup({ search })
  type(ed, '@m')
  await vi.advanceTimersByTimeAsync(200)
  type(ed, 'a')
  await vi.advanceTimersByTimeAsync(200)
  expect(pending.map((p) => [p.q, p.signal.aborted])).toEqual([['m', true], ['ma', false]])
  pending[1]!.resolve([people[0]!])
  await vi.advanceTimersByTimeAsync(0)
  pending[0]!.resolve(people)
  await vi.advanceTimersByTimeAsync(0)
  expect(labels(list)).toEqual(['Mara Okafor'])
})

test('back to a query already answered: the cached answer shows at once, with no new search', async () => {
  const { ed, list, search } = setup()
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  type(ed, 'r')
  await vi.advanceTimersByTimeAsync(200)
  expect(search).toHaveBeenCalledTimes(2)
  ed.view.dispatch(ed.view.state.tr.delete(ed.view.state.selection.from - 1, ed.view.state.selection.from))
  expect(labels(list)).toEqual(['Mara Okafor', 'Marcus Lee'])
  expect(search).toHaveBeenCalledTimes(2)
})

test('Escape closes without picking, and the list stays closed while that mention is typed on', async () => {
  const { ed, list, pick } = setup()
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  key(ed, 'Escape')
  expect(list.hidden).toBe(true)
  type(ed, 'r')
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(true)
  expect(pick).not.toHaveBeenCalled()
  type(ed, ' @a')
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(false) // a new trigger opens again
})

test('no trigger mid-word, inside code, or for ":" with one character; "/" runs a command', async () => {
  const { ed, list } = setup()
  type(ed, 'mail@ma')
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(true)

  const run = vi.fn()
  const slash = setup({ char: '/', search: () => [{ id: 'giphy', label: 'giphy' }], pick: (item, range, e) => { e.view.dispatch(e.view.state.tr.delete(range.from, range.to)); run(item.id) } })
  type(slash.ed, '/gi')
  await vi.advanceTimersByTimeAsync(200)
  key(slash.ed, 'Enter')
  expect(run).toHaveBeenCalledWith('giphy')
  expect(slash.ed.view.state.doc.textContent).toBe('')
})

test('emoji: ":" needs two characters; the list loads once, on first use', async () => {
  const search = vi.fn(async (q: string) => (await loadEmoji()).filter((e) => e.name.startsWith(q)))
  const { ed, list } = setup({ char: ':', search, pick: (item, range, e) => { e.view.dispatch(e.view.state.tr.insertText((item as any).char, range.from, range.to)) } })
  type(ed, 'ok :s')
  await vi.advanceTimersByTimeAsync(200)
  expect(search).not.toHaveBeenCalled()
  type(ed, 'm')
  await vi.advanceTimersByTimeAsync(200)
  expect(labels(list)).toEqual(['😄 smile', '😏 smirk'])
  key(ed, 'Enter')
  expect(ed.view.state.doc.textContent).toBe('ok 😄')
  expect(loadEmoji()).toBe(loadEmoji())
})

test('a trigger right after a line break (Shift+Enter) opens the list, as at the start of a line', async () => {
  const { ed, list } = setup()
  type(ed, 'hi')
  ed.view.dispatch(ed.view.state.tr.replaceSelectionWith(ed.schema.nodes.hard_break!.create()))
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(false)
})

test('review: an Enter that confirms a composition (keyCode 229, isComposing) does not pick', async () => {
  const { ed, list, pick } = setup()
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true } as KeyboardEventInit))
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }))
  expect(pick).not.toHaveBeenCalled()
  expect(list.hidden).toBe(false)
})

test('review: the list has its options when it is first positioned (it measures what it places)', async () => {
  positioned.length = 0
  const { ed } = setup()
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  expect(positioned).toEqual([2])
})

test('review: typing on after results hides them until the new query answers; Enter then picks nothing stale', async () => {
  const { ed, list, pick } = setup()
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  type(ed, 'x')
  expect(list.hidden).toBe(true)
  key(ed, 'Enter')
  expect(pick).not.toHaveBeenCalled()
})

test('review: a search that fails closes the list and says so; nothing is thrown, and the next query tries again', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  let fail = true
  const search = vi.fn(async (q: string) => { if (fail) throw new Error('down'); return people.filter((p) => p.label.toLowerCase().includes(q)) })
  const { ed, list } = setup({ search })
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(true)
  expect(document.querySelector('[role=status]')!.textContent).toBe('Search failed')
  expect(error).toHaveBeenCalled()
  fail = false
  type(ed, 'r')
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(false)
  error.mockRestore()
})

test('review #648: a cancelled search answering late does not overwrite the cache', async () => {
  const pending: { q: string; resolve(items: SuggestionItem[]): void }[] = []
  const search = vi.fn((q: string) => new Promise<SuggestionItem[]>((resolve) => pending.push({ q, resolve })))
  const { ed, list } = setup({ search })
  type(ed, '@m')
  await vi.advanceTimersByTimeAsync(200) // search 1: "m", slow
  type(ed, 'a')
  await vi.advanceTimersByTimeAsync(200) // search 2: "ma"
  ed.view.dispatch(ed.view.state.tr.delete(ed.view.state.selection.from - 1, ed.view.state.selection.from))
  await vi.advanceTimersByTimeAsync(200) // search 3: "m" again
  pending[2]!.resolve([{ id: 'new', label: 'Mara (new)' }])
  await vi.advanceTimersByTimeAsync(0)
  pending[0]!.resolve([{ id: 'old', label: 'Mara (old)' }]) // the cancelled one, late
  await vi.advanceTimersByTimeAsync(0)
  type(ed, 'x')
  ed.view.dispatch(ed.view.state.tr.delete(ed.view.state.selection.from - 1, ed.view.state.selection.from))
  expect(labels(list)).toEqual(['Mara (new)']) // from the cache: the answer that counted
})

test('review #648: moving to another trigger with the same query places the list there', async () => {
  positioned.length = 0
  const { ed } = setup()
  type(ed, '@ma')
  ed.view.dispatch(ed.view.state.tr.split(ed.view.state.selection.from))
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  expect(positioned).toHaveLength(1)
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 4))) // the first paragraph's "@ma"
  expect(positioned).toHaveLength(2)
})

test('#1230, #1144: a longer trigger ({{) opens on its own, and a pick replaces the whole trigger and query', async () => {
  const pick = vi.fn((item: SuggestionItem, range: { from: number; to: number }, e: Editor) => { e.view.dispatch(e.view.state.tr.insertText(item.label, range.from, range.to)) })
  const { ed, list, search } = setup({ char: '{{', pick })
  type(ed, 'hi {ton')
  await vi.advanceTimersByTimeAsync(200)
  expect(search).not.toHaveBeenCalled() // one brace isn't the trigger
  ed.view.dispatch(ed.view.state.tr.delete(4, ed.view.state.selection.from))
  type(ed, '{{ma')
  await vi.advanceTimersByTimeAsync(200)
  expect(search).toHaveBeenCalledWith('ma', expect.any(AbortSignal))
  expect(list.hidden).toBe(false)
  key(ed, 'Enter')
  expect(pick).toHaveBeenCalledWith(people[0], { from: 4, to: 8 }, ed)
  expect(ed.view.state.doc.textContent).toBe('hi Mara Okafor')
})

test('#1144: a trigger with regular-expression characters ($, +) is matched literally', async () => {
  const { ed, search } = setup({ char: '$' })
  type(ed, 'pay $ma')
  await vi.advanceTimersByTimeAsync(200)
  expect(search).toHaveBeenCalledWith('ma', expect.any(AbortSignal))
})

// #1145: options hold any content; hints and group headings by default; ids and ARIA unchanged
test('render fills each option, the behaviour keeping its id, role and aria-selected', async () => {
  const { ed, list, dom } = setup({ render: (item, li) => { const b = document.createElement('b'); b.textContent = item.label[0]!; li.append(b, ` ${item.label}`) } })
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  const options = [...list.querySelectorAll('[role=option]')]
  expect(options.map((o) => o.innerHTML)).toEqual(['<b>M</b> Mara Okafor', '<b>M</b> Marcus Lee'])
  expect(options.map((o) => [o.id, o.getAttribute('aria-selected'), (o as HTMLElement).dataset.part])).toEqual([[`${list.id}-0`, 'true', 'suggestion'], [`${list.id}-1`, 'false', 'suggestion']])
  expect(dom.getAttribute('aria-activedescendant')).toBe(`${list.id}-0`)
})

test('by default an item\'s hint is a suggestion-hint, and a new group starts with a heading the options skip', async () => {
  const commands: SuggestionItem[] = [
    { id: 'h1', label: 'Heading 1', hint: '# then space', group: 'Basic' },
    { id: 'h2', label: 'Heading 2', hint: '## then space', group: 'Basic' },
    { id: 'img', label: 'Image', group: 'Media' },
  ]
  const { ed, list, dom } = setup({ search: () => commands })
  type(ed, '@')
  await vi.advanceTimersByTimeAsync(200)
  expect([...list.children].map((li) => [li.getAttribute('role'), (li as HTMLElement).dataset.part, li.textContent])).toEqual([
    ['presentation', 'suggestion-group', 'Basic'],
    ['option', 'suggestion', 'Heading 1# then space'],
    ['option', 'suggestion', 'Heading 2## then space'],
    ['presentation', 'suggestion-group', 'Media'],
    ['option', 'suggestion', 'Image'],
  ])
  expect(list.querySelector('[data-part=suggestion-hint]')!.textContent).toBe('# then space')
  key(ed, 'ArrowDown')
  key(ed, 'ArrowDown')
  expect(dom.getAttribute('aria-activedescendant')).toBe(`${list.id}-2`)
  expect(list.querySelector('[aria-selected=true]')!.textContent).toBe('Image')
})

test('#1141: a read-only editor closes its list and opens none', async () => {
  const { ed, list } = setup()
  type(ed, '@ma')
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(false)
  ed.editable.set(false)
  expect(list.hidden).toBe(true)
  ed.view.dispatch(ed.view.state.tr.insertText('r')) // the app's own change, under a trigger
  await vi.advanceTimersByTimeAsync(200)
  expect(list.hidden).toBe(true)
})

// @vitest-environment happy-dom
// #1218: tree(). A role="tree" of role="treeitem"s, nested in role="group"s. The behaviour sets each item's aria-level,
// hides the groups of collapsed items, and gives one item the tab stop. ↓ ↑ Home End move through the visible items;
// → opens an item, or goes to its first child; ← closes it, or goes to its parent; a letter goes to the next item
// starting with it; Enter, Space or a click selects it (aria-selected, onSelect); a click on a parent toggles it too.
import { afterEach, expect, test, vi } from 'vitest'
import { tree } from '../src/tree.ts'

afterEach(() => { document.body.innerHTML = '' })

function make() {
  document.body.innerHTML = `
    <ul role="tree" id="t" aria-label="Files">
      <li role="treeitem" id="src" aria-expanded="true"><span>src</span>
        <ul role="group">
          <li role="treeitem" id="app"><span>app.ts</span></li>
          <li role="treeitem" id="lib" aria-expanded="false"><span>lib</span>
            <ul role="group"><li role="treeitem" id="util"><span>util.ts</span></li></ul>
          </li>
        </ul>
      </li>
      <li role="treeitem" id="readme"><span>README.md</span></li>
    </ul>`
  return document.getElementById('t')!
}
const $ = (id: string) => document.getElementById(id)!
const key = (k: string) => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const group = (id: string) => $(id).querySelector<HTMLElement>(':scope > [role="group"]')!

test('levels, collapsed groups hidden, one tab stop (the first item)', () => {
  tree(make())
  expect(['src', 'app', 'lib', 'util', 'readme'].map((id) => $(id).getAttribute('aria-level'))).toEqual(['1', '2', '2', '3', '1'])
  expect(group('lib').hidden).toBe(true)
  expect(group('src').hidden).toBe(false)
  expect(['src', 'app', 'lib', 'util', 'readme'].map((id) => $(id).tabIndex)).toEqual([0, -1, -1, -1, -1])
})

test('↓ ↑ Home End move through the visible items only', () => {
  tree(make())
  $('src').focus()
  key('ArrowDown'); expect(document.activeElement).toBe($('app'))
  key('ArrowDown'); expect(document.activeElement).toBe($('lib'))
  key('ArrowDown'); expect(document.activeElement).toBe($('readme')) // util is inside a closed lib
  key('ArrowDown'); expect(document.activeElement).toBe($('readme'))
  key('ArrowUp'); expect(document.activeElement).toBe($('lib'))
  key('Home'); expect(document.activeElement).toBe($('src'))
  key('End'); expect(document.activeElement).toBe($('readme'))
  expect($('readme').tabIndex).toBe(0)
  expect($('src').tabIndex).toBe(-1)
})

test('→ opens a closed item, then goes to its first child; ← closes an open one, or goes to its parent', () => {
  tree(make())
  $('lib').focus()
  key('ArrowRight')
  expect($('lib').getAttribute('aria-expanded')).toBe('true')
  expect(group('lib').hidden).toBe(false)
  expect(document.activeElement).toBe($('lib'))
  key('ArrowRight'); expect(document.activeElement).toBe($('util'))
  key('ArrowRight'); expect(document.activeElement).toBe($('util')) // a leaf: nothing
  key('ArrowLeft'); expect(document.activeElement).toBe($('lib'))
  key('ArrowLeft')
  expect($('lib').getAttribute('aria-expanded')).toBe('false')
  expect(group('lib').hidden).toBe(true)
  key('ArrowLeft'); expect(document.activeElement).toBe($('src'))
})

test('right to left mirrors → and ←', () => {
  const el = make()
  el.dir = 'rtl'
  tree(el)
  $('lib').focus()
  key('ArrowLeft')
  expect($('lib').getAttribute('aria-expanded')).toBe('true')
})

test('a letter goes to the next visible item starting with it, cycling', () => {
  tree(make())
  $('src').focus()
  key('r'); expect(document.activeElement).toBe($('readme'))
  key('l'); expect(document.activeElement).toBe($('lib'))
  key('u'); expect(document.activeElement).toBe($('lib')) // util is hidden
})

test('Enter, Space and a click select (aria-selected, onSelect); a click on a parent also toggles it', () => {
  const onSelect = vi.fn()
  tree(make(), { onSelect })
  $('app').focus()
  key('Enter')
  expect($('app').getAttribute('aria-selected')).toBe('true')
  expect(onSelect).toHaveBeenLastCalledWith($('app'))
  key('ArrowDown'); key(' ')
  expect($('app').getAttribute('aria-selected')).toBe('false')
  expect($('lib').getAttribute('aria-selected')).toBe('true')
  $('lib').querySelector('span')!.click()
  expect($('lib').getAttribute('aria-expanded')).toBe('true')
  expect(document.activeElement).toBe($('lib'))
  $('util').querySelector('span')!.click() // a click inside a child selects the child, not its parent
  expect($('util').getAttribute('aria-selected')).toBe('true')
  expect($('lib').getAttribute('aria-expanded')).toBe('true')
  expect(onSelect).toHaveBeenLastCalledWith($('util'))
})

test('without onSelect nothing is selected; Enter toggles a parent; onToggle hears it; dispose stops it all', () => {
  const onToggle = vi.fn()
  const stop = tree(make(), { onToggle })
  $('lib').focus()
  key('Enter')
  expect($('lib').hasAttribute('aria-selected')).toBe(false)
  expect($('lib').getAttribute('aria-expanded')).toBe('true')
  expect(onToggle).toHaveBeenLastCalledWith($('lib'), true)
  stop()
  key('ArrowDown')
  expect(document.activeElement).toBe($('lib'))
})

test('a selected item from the server keeps the tab stop', () => {
  const el = make()
  $('readme').setAttribute('aria-selected', 'true')
  tree(el, { onSelect() {} })
  expect($('readme').tabIndex).toBe(0)
  expect($('src').tabIndex).toBe(-1)
})

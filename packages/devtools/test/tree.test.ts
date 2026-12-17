// @vitest-environment happy-dom
// #1652: the component tree comes from the page's own HTML contract: cl-c-<id> classes and <cl-island> elements.
import { expect, test } from 'vitest'
import { buildTree, type TreeNode } from '../src/tree.ts'

const scopes = { 'layout-1': 'src/layouts/main.tscl', 'card-2': 'src/components/card.tscl', 'counter-3': 'src/components/counter.tscl', 'list-4': 'src/components/list.tscl' }
const brief = (n: TreeNode): unknown => [n.kind, n.file, ...(n.children.length ? [n.children.map(brief)] : [])]

function page(): void {
  document.body.innerHTML = `
    <main class="cl-c-layout-1">
      <article class="cl-c-card-2"><h2>Card</h2>
        <p>slot content</p>
        <cl-island c="counter" src="/src/components/counter.tscl?t=1" p='{"start":2,"when":{"$cl":"d","v":"2026-12-17T00:00:00.000Z"}}' s='{"n":2}' a="visible" data-cl-ready>
          <button class="cl-c-counter-3">2</button>
        </cl-island>
      </article>
      <cl-island c="list" src="/src/components/list.tscl" p="{}" a="idle">
        <ul class="cl-c-list-4"><li>
          <cl-island c="counter" src="/src/components/counter.tscl" p='{"start":0}' a="load" data-cl-error><button class="cl-c-counter-3">0</button></cl-island>
        </li></ul>
      </cl-island>
      <section class="cl-c-unknown-9">not ours</section>
    </main>`
  ;(document.querySelector('cl-island') as Element & { __cl_hot?: () => unknown }).__cl_hot = () => ({ n: 5 })
}

test('components and islands nest as in the page; an island and its own root are one node', () => {
  page()
  const { roots } = buildTree(document.body, scopes)
  expect(roots.map(brief)).toEqual([
    ['component', 'src/layouts/main.tscl', [
      ['component', 'src/components/card.tscl', [['island', 'src/components/counter.tscl']]],
      ['island', 'src/components/list.tscl', [['island', 'src/components/counter.tscl']]],
      ['component', undefined],
    ]],
  ])
})

test('an island node has its attach mode, status, props, server state and live state', () => {
  page()
  const { roots } = buildTree(document.body, scopes)
  const counter = roots[0]!.children[0]!.children[0]!
  expect(counter.name).toBe('counter')
  expect(counter.island).toEqual({ attach: 'visible', status: 'ready', props: { start: 2, when: new Date('2026-12-17T00:00:00.000Z') }, state: { n: 2 }, live: { n: 5 } })
  const list = roots[0]!.children[1]!
  expect(list.island).toMatchObject({ attach: 'idle', status: 'waiting', props: {}, state: undefined, live: undefined })
  expect(list.children[0]!.island!.status).toBe('error')
})

test('any element maps to the node of its nearest component', () => {
  page()
  const { roots, nearest } = buildTree(document.body, scopes)
  expect(nearest(document.querySelector('h2')!)).toBe(roots[0]!.children[0])
  expect(nearest(document.querySelector('cl-island button')!)).toBe(roots[0]!.children[0]!.children[0])
  expect(nearest(document.querySelector('li')!)).toBe(roots[0]!.children[1])
  expect(nearest(document.body)).toBeUndefined()
})

test('a bad p attribute shows as text, not a crash', () => {
  document.body.innerHTML = `<cl-island c="x" src="/src/x.tscl" p="{oops" a="load"><b class="cl-c-x-1">x</b></cl-island>`
  expect(buildTree(document.body, {}).roots[0]!.island!.props).toBe('{oops')
})

// The panel's view of the tree (#1653).
import { expect, test } from 'vitest'
import { badgeOf, flatten, nameOf, show } from '../src/inspect.ts'
import type { TreeNode } from '../src/tree.ts'

const node = (file: string | undefined, children: TreeNode[] = [], island?: TreeNode['island']): TreeNode => ({ kind: island ? 'island' : 'component', file, elements: [], children, island })

test('rows keep page order and depth', () => {
  const tree = [node('a.tscl', [node('b.tscl', [node('c.tscl')]), node('d.tscl')])]
  expect(flatten(tree).map((r) => [r.node.file, r.depth])).toEqual([['a.tscl', 0], ['b.tscl', 1], ['c.tscl', 2], ['d.tscl', 1]])
})

test('names, badges and values read plainly', () => {
  expect(nameOf(node('src/components/card.tscl'))).toBe('card.tscl')
  expect(nameOf(node(undefined))).toBe('unknown component')
  expect(badgeOf(node('x', [], { attach: 'idle', status: 'ready', props: {}, state: undefined, live: undefined }))).toBe('island · idle · ready')
  expect(show({ a: new Map([['k', 1]]), b: new Set([2]), c: 3n, d: undefined })).toBe('{"a":{"k":1},"b":[2],"c":"3n","d":null}')
  expect(show(undefined)).toBe('—')
  expect(show('{raw')).toBe('{raw')
})

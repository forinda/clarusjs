// A component that renders itself from nested data (a reply thread) stops at a depth limit with an error naming it,
// instead of a bare stack overflow; data that contains itself (a cycle) hits the same limit.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const source = `@import TreeNode from './tree-node.tscl'
@input node: { text: string; children: any[] }
<li>{{ node.text }}<ul>@for (child of node.children; track $index) { <TreeNode [node]="child" /> }</ul></li>
`
const tree = async () => {
  const code = compile(source, { file: 'tree-node.tscl', target: 'server', clientUrl: '/t' }).code
  return importCode(code, 'tree-node', { './tree-node.tscl': code })
}
const chain = (depth: number) => {
  let node = { text: 'leaf', children: [] as unknown[] }
  for (let i = 0; i < depth; i++) node = { text: `n${i}`, children: [node] }
  return node
}

test('nesting within the limit renders', async () => {
  const { render } = await tree()
  expect(render({ node: chain(100) })).toContain('leaf')
})

test('nesting past the limit is an error naming the component', async () => {
  const { render } = await tree()
  expect(() => render({ node: chain(5000) })).toThrow(/<tree-node> .*256 components deep/)
})

test('data that contains itself is the same error, not a stack overflow', async () => {
  const { render } = await tree()
  const node: { text: string; children: unknown[] } = { text: 'loop', children: [] }
  node.children.push(node)
  expect(() => render({ node })).toThrow(/<tree-node> .*256 components deep/)
})

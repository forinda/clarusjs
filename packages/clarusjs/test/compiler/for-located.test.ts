// #842 P7: a list that isn't one, and an error inside a row, say where the @for is when the server renders it.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const render = async (source: string, props: object, id: string) =>
  (await importCode(compile(source, { file: 'src/components/rows.tscl', target: 'server', clientUrl: '/rows.js' }).code, id)).render(props) as string

const plain = '@input list: any\n<ul>\n  @for (r of list; track r.id) {\n    <li>{{ r.name }}</li>\n  }\n</ul>\n'
const island = '@input list: any\n<script>\n  let n = state(0)\n</script>\n<ul (click)="n++">\n  @for (r of list; track r.id) {\n    <li>{{ r.name }}</li>\n  }\n</ul>\n'

test('#842 P7: a list that is not iterable names the @for, its list and what it got, in and out of islands', async () => {
  for (const [source, id, line] of [[plain, 'p7-a', 3], [island, 'p7-b', 6]] as const) {
    await expect(render(source, { list: { a: 1 } }, id)).rejects.toThrow(`src/components/rows.tscl:${line}:14: @for (r of list) needs a list (an array or another iterable), not an object`)
    await expect(render(source, { list: 3 }, `${id}2`)).rejects.toThrow(new RegExp(`rows\\.tscl:${line}:14: .*not a number`))
  }
})

test('#842 P7: an error inside a row says which @for and which row, and keeps the error as its cause', async () => {
  for (const [source, id, line] of [[plain, 'p7-c', 3], [island, 'p7-d', 6]] as const) {
    const failed = await render(source, { list: [{ id: 1, name: 'a' }, null] }, id).then(() => undefined, (e: Error) => e)
    expect(failed?.message).toMatch(new RegExp(`^src/components/rows\\.tscl:${line}:14: @for \\(r of list\\), row 2: Cannot read properties of null`))
    expect((failed?.cause as Error | undefined)?.message).toMatch(/^Cannot read properties of null/)
  }
})

test('#842 P7: null and undefined still render @empty, and good lists render as before', async () => {
  expect((await render(plain, { list: null }, 'p7-e')).replace(/\s/g, '')).toBe('<ul></ul>')
  expect((await render(plain, { list: [{ id: 1, name: 'a' }] }, 'p7-f')).replace(/\s/g, '')).toBe('<ul><li>a</li></ul>')
})

test('#842 P7 review: the location names the file from src/ on, never its whole path; a render module for the browser has none', () => {
  const server = compile(plain, { file: '/home/dev/app/src/components/rows.tscl', target: 'server' }).code
  expect(server).toContain('"src/components/rows.tscl:3:14: @for (r of list)"')
  expect(server).not.toContain('/home/dev')
  const browser = compile(plain, { file: '/home/dev/app/src/components/rows.tscl', target: 'server', renderImports: true }).code
  expect(browser).not.toMatch(/__cl_rows|__cl_row\(|home\/dev|rows\.tscl:3/)
})

test('#842 P7 review: the list\'s iterator is read once; a thrown value without text keeps its place and its cause', async () => {
  const { forRows, forRow } = await import('../../src/runtime/server.ts')
  let reads = 0
  const once = { get [Symbol.iterator]() { return reads++ ? undefined : function* () { yield 1; yield 2 } } }
  expect(forRows(once, 'x.tscl:1:1: @for (r of list)')).toEqual([1, 2])
  const odd = Object.create(null)
  let caught: Error | undefined
  try { forRow('x.tscl:1:1: @for (r of list)', () => { throw odd })(1, 0) } catch (e) { caught = e as Error }
  expect(caught?.message).toBe('x.tscl:1:1: @for (r of list), row 1: a value that has no text')
  expect(caught?.cause).toBe(odd)
})

test('#842 P7 review: a template that names a loop __cl_row (free outside an island) renders as before', async () => {
  const src = '<p>@for (__cl_row of [[1]]) { @for (r of __cl_row) { {{ r }} } }</p>\n'
  const { code } = compile(src, { file: '/app/src/components/nested.tscl', target: 'server' })
  const mod = await importCode(code, 'nested')
  expect(await mod.render({})).toContain('1')
})

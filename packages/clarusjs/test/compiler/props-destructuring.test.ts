// const { name, size = 'sm' } = defProps<T>(): the same inputs as const props = defProps<T>(), read by name (reactive: the
// compiler binds them, as it does @input names).
import { expect, test } from 'vitest'
import { compile, parse } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const src = `<script lang="ts">
  interface Props {
    /** The label. */
    label: string
    size?: 'sm' | 'lg'
    count?: number
  }
  const { label, size = 'sm', count } = defProps<Props>(() => ({ count: 0 }))
</script>
<span [data-size]="size">{{ label }} {{ count }}</span>
`

test("the pattern's names are the inputs; a default in the pattern counts like one from the callback", async () => {
  const p = parse(src, 'a.tscl')
  expect(p.inputs.map((i) => [i.name, i.default, i.doc])).toEqual([['label', undefined, '/** The label. */'], ['size', "'sm'", undefined], ['count', '0', undefined]])
  expect(p.props).toBeUndefined() // no props object: the names are read directly
  expect(compile(src, { file: 'a.tscl', target: 'client' }).code.trim()).toBe('export {}') // declarations only: static
  const html = await (await importCode(compile(src, { file: 'a.tscl', target: 'server' }).code, 'destructure')).render({ label: 'Hi' })
  expect(html).toMatch(/<span data-size="sm"[^>]*>Hi 0<\/span>/)
})

test('a reactive island reads destructured names that follow new props', async () => {
  const island = `<script lang="ts">\n  const { count = 0 } = defProps<{ count?: number }>()\n  const double = derived(() => count * 2)\n</script>\n<p>{{ count }} {{ double }}</p>\n`
  const client = compile(island, { file: 'b.tscl', target: 'client' }).code
  expect(client).toContain('const count = state(')
  expect(client).toContain('count.get() * 2')
})

test('mistakes are located errors: a renamed or rest element, a default for a required prop, two defaults for one', () => {
  const at = (script: string) => { try { compile(`<script lang="ts">\n${script}\n</script>\n<p></p>`, { file: 'a.tscl', target: 'client' }); return 'compiled' } catch (e) { return (e as Error).message } }
  expect(at('  const { label: text } = defProps<{ label: string }>()')).toMatch(/a\.tscl:2:\d+ defProps\(\): .*renam/)
  expect(at('  const { a, ...rest } = defProps<{ a: string; b?: number }>()')).toMatch(/a\.tscl:2:\d+ defProps\(\): .*\.\.\.rest/)
  expect(at("  const { label = 'x' } = defProps<{ label: string }>()")).toMatch(/defProps\(\): "label" is required/)
  expect(at('  const { n = 1 } = defProps<{ n?: number }>(() => ({ n: 2 }))')).toMatch(/defProps\(\): "n" has a default twice/)
  expect(at('  const { nope } = defProps<{ a?: string }>()')).toMatch(/defProps\(\): "nope" isn't a prop/)
})

test('a pattern default may read an earlier name in the pattern, whatever order the type declares them in', async () => {
  const s = `<script lang="ts">\n  const { first = 1, second = first } = defProps<{ second?: number; first?: number }>()\n</script>\n<p>{{ first }} {{ second }}</p>\n`
  expect(parse(s, 'c.tscl').inputs.map((i) => i.name)).toEqual(['first', 'second'])
  const server = await importCode(compile(s, { file: 'c.tscl', target: 'server' }).code, 'destructure-order')
  expect(await server.render({})).toContain('1 1')
  expect(await server.render({ first: 5 })).toContain('5 5')
  const island = s.replace('</script>', '  let n = state(0)\n</script>')
  const client = compile(island, { file: 'c.tscl', target: 'client' }).code
  expect(client.indexOf('const first')).toBeLessThan(client.indexOf('const second'))
})

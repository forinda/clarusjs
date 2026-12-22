// @vitest-environment happy-dom
// #830: props whose names can't be a JavaScript binding (class, default, …) work when read as props.x. Based on #1457.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
let n = 0
const at = (src: string) => { try { compile(src, { file: 'a.tscl', target: 'client' }); return 'compiled' } catch (e) { return (e as Error).message } }

/** Server render with `props`, client attach, then the update with `next`: the island's text each time. */
async function run(src: string, props: object, next: object) {
  const id = `pn${n++}`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, id + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  document.body.innerHTML = await s.render(props)
  const island = document.querySelector('cl-island')!
  const first = island.textContent
  const update = c.attach(island, props)
  const attached = island.textContent
  update(next)
  return [first, attached, island.textContent]
}

test('reserved-word props render, attach and update when read as props.x', async () => {
  const src = `<script lang="ts">
  const props = defProps<{ class: string; default?: string }>(() => ({ default: 'dflt' }))
  let open = state(false)
</script>
<button (click)="open = !open">{{ props.class }}|{{ props.default }}</button>
`
  expect(await run(src, { class: 'a' }, { class: 'b', default: 'd' })).toEqual(['a|dflt', 'a|dflt', 'b|d'])
})

test('strict-mode words (let, static, yield, await, eval) are props too', async () => {
  const src = `<script lang="ts">
  const props = defProps<{ let: string; static: string; yield: string; await: string; eval: string }>()
  let open = state(false)
</script>
<button (click)="open = !open">{{ props.let }}{{ props.static }}{{ props.yield }}{{ props.await }}{{ props.eval }}</button>
`
  expect(await run(src, { let: 1, static: 2, yield: 3, await: 4, eval: 5 }, { let: 6, static: 7, yield: 8, await: 9, eval: 0 })).toEqual(['12345', '12345', '67890'])
})

test('a stateless component reads a reserved-word prop too', async () => {
  const src = `<script lang="ts">
  const props = defProps<{ for: string }>()
</script>
<label [for]="props.for">x</label>
`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, `pn${n++}`)
  expect(await s.render({ for: 'f' })).toContain('for="f"')
  expect(compile(src, { file: 'x.tscl', target: 'client' }).code.trim()).toBe('export {}')
})

test('a reserved word that must be a variable stays an error, saying what to write', () => {
  expect(at('@input class: string\n<p></p>')).toMatch(/^a\.tscl:1:8 "class" can't be a variable name: read it as props\.class, from const props = defProps<\{ class: … \}>\(\)/)
  expect(at('<script lang="ts">\n  const { label: l } = defProps<{ label: string }>()\n</script>\n<p></p>')).toMatch(/renaming it \(label: l\) isn't supported: read props\.label from const props = defProps<T>\(\)/)
})

test("#1474: a prop whose name isn't an identifier ('data-x') renders, attaches and updates when read as props['data-x']", async () => {
  const src = `<script lang="ts">
  const props = defProps<{ 'data-x': string; 'aria-note'?: string }>(() => ({ 'aria-note': 'n' }))
  let open = state(false)
</script>
<button (click)="open = !open">{{ props['data-x'] }}|{{ props['aria-note'] }}</button>
`
  expect(await run(src, { 'data-x': 'a' }, { 'data-x': 'b', 'aria-note': 'm' })).toEqual(['a|n', 'a|n', 'b|m'])
})

test('#1474: aliases never collide: data-x beside data_x, and a prop named like an alias', async () => {
  const src = `<script lang="ts">
  const props = defProps<{ 'data-x': string; data_x: string; __cl_p0: string; class: string; __cl_p_class: string }>()
  let open = state(false)
</script>
<button (click)="open = !open">{{ props['data-x'] }}{{ props.data_x }}{{ props.__cl_p0 }}{{ props.class }}{{ props.__cl_p_class }}</button>
`
  expect(await run(src, { 'data-x': 1, data_x: 2, __cl_p0: 3, class: 4, __cl_p_class: 5 }, { 'data-x': 6, data_x: 7, __cl_p0: 8, class: 9, __cl_p_class: 0 })).toEqual(['12345', '12345', '67890'])
})

test("#1474: @input data-x says to read it as props['data-x'] from defProps()", () => {
  expect(at('@input data-x: string\n<p></p>')).toMatch(/^a\.tscl:1:8 "data-x" can't be a variable name: read it as props\['data-x'\], from const props = defProps<\{ 'data-x': … \}>\(\)/)
})

test('a destructured defProps() whose type has a prop no variable can have says to read the object', () => {
  expect(at("<script lang=\"ts\">\n  const { label } = defProps<{ 'data-x': string; label: string }>()\n</script>\n<p>{{ label }}</p>")).toMatch(/^a\.tscl:2:32 "data-x" can't be a variable name: read it as props\['data-x'\], from const props = defProps/)
})

test('#1475: declaring a class or style prop warns at its name: the parent\'s attribute goes to the root', () => {
  const warned = (src: string) => compile(src, { file: 'a.tscl', target: 'client' }).warnings.map((w) => w.message)
  expect(warned('<script lang="ts">\n  const props = defProps<{ class?: string; style?: string; tone?: string }>()\n</script>\n<p>{{ props.tone }}</p>')).toEqual([
    expect.stringMatching(/^a\.tscl:2:28 "class" as a prop: a parent's class="…" on this component goes to its root element, not to this prop; name it for what it means \(tone, variant\)/),
    expect.stringMatching(/^a\.tscl:2:44 "style" as a prop: a parent's style="…"/),
  ])
  expect(warned('@input style: string\n<p>{{ style }}</p>')).toEqual([expect.stringMatching(/^a\.tscl:1:8 "style" as a prop/)])
  expect(warned('<script lang="ts">\n  const props = defProps<{ tone?: string }>()\n</script>\n<p>{{ props.tone }}</p>')).toEqual([])
})

test('#830: renaming a prop whose name isn\'t an identifier suggests props[\'data-x\'], valid JavaScript', () => {
  expect(at('<script lang="ts">\n  const { \'data-x\': x } = defProps<{ \'data-x\': string }>()\n</script>\n<p></p>')).toMatch(/renaming it \('data-x': x\) isn't supported: read props\['data-x'\] from const props = defProps<T>\(\)/)
  expect(at('<script lang="ts">\n  const { [k]: x } = defProps<{ a: string }>()\n</script>\n<p></p>')).toMatch(/read props\[k\] from const props/)
})

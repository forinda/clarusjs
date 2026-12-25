// @vitest-environment happy-dom
// #825 P1: every class and style form an element takes works on a component tag too: class="a {{ x }}", [class] (a
// string, an object or an array), [class.x], [style] and [style.x]. They fold at the call site into the one class and
// style the child already takes, on the server and when an island re-renders the child.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const card = '<section class="card"><slot /></section>\n'
const server = (source: string, file: string, scope: string) => compile(source, { file, target: 'server', clientUrl: `/${file}`, scope }).code
const deps = { './card.tscl': server(card, 'card.tscl', 'k'), './card.tscl?render': server(card, 'card.tscl', 'k') }
let n = 0
const render = async (parent: string, props: object = {}) =>
  ((await importCode(server(parent, 'p.tscl', 'p'), `ccf${n++}`, deps, true)) as { render: (p: object) => string }).render(props)
const page = (tag: string) => `@import card from './card.tscl'\n@input x: string\n@input on: boolean\n<div>${tag}</div>\n`

test('#825 P1: class="a {{ x }}", [class.x] and a bound [class] land on the child\'s root, after its own and the scope class', async () => {
  expect(await render(page('<card class="wide {{ x }}" [class.on]="on">c</card>'), { x: 'big', on: true })).toContain('<section class="card cl-c-k wide big on">c</section>')
  expect(await render(page('<card class="wide {{ x }}" [class.on]="on">c</card>'), { x: null, on: false })).toContain('<section class="card cl-c-k wide">c</section>')
  expect(await render(page('<card [class]="{ a: on, b: !on }">c</card>'), { on: true })).toContain('<section class="card cl-c-k a">c</section>')
  expect(await render(page('<card [class]="[\'a\', on && \'b\', null]">c</card>'), { on: false })).toContain('<section class="card cl-c-k a">c</section>')
  expect(await render(page('<card [class]="x">c</card>'), { x: 'one two' })).toContain('<section class="card cl-c-k one two">c</section>')
  expect(await render(page('<card [class]="x">c</card>'), { x: '' })).toContain('<section class="card cl-c-k">c</section>')
})

test('#825 P1: a static class still folds at build time: no runtime merge', () => {
  expect(server(page('<card class="wide">c</card>'), 'p.tscl', 'p')).not.toContain('__cl_classValue')
})

test('#825 P1: [style.x], [style.--x] and [style] with style="…" fold into the style the child\'s root takes', async () => {
  expect(await render(page('<card style="margin: 0" [style.color]="x" [style.--accent]="x">c</card>'), { x: 'red' })).toContain('<section class="card cl-c-k" style="margin: 0; color: red; --accent: red;">c</section>')
  expect(await render(page('<card [style]="{ color: x, fontSize: on ? \'2em\' : null }">c</card>'), { x: 'red', on: false })).toContain('style="color: red;"')
})

test('#825 P1: in an island, a component tag\'s bound class and style follow its state', async () => {
  const island = `<script lang="ts">
  import NiceCard from './card.tscl'
  let on = state(false)
</script>
<div><nice-card class="base" [class.on]="on" [style.--w]="on ? '2px' : null">c</nice-card><button type="button" (click)="on = !on">t</button></div>`
  const s = await importCode(server(island, 'i.tscl', 'i'), `ccf-is${n}`, deps, true)
  const c = await importCode(compile(island, { file: 'i.tscl', target: 'client', scope: 'i' }).code, `ccf-ic${n++}`, deps)
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  const section = () => document.querySelector('section')!
  expect(section().className).toBe('card cl-c-k base')
  document.querySelector('button')!.click()
  await new Promise((r) => setTimeout(r, 0))
  expect(section().className).toBe('card cl-c-k base on')
  expect(section().getAttribute('style')).toBe('--w: 2px;')
  document.querySelector('button')!.click()
  await new Promise((r) => setTimeout(r, 0))
  expect(section().className).toBe('card cl-c-k base')
})

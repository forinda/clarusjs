// @vitest-environment happy-dom
// #831 item 7: [style.x] in an island sets only its own properties; a property set by something else ([use], a
// library) survives its updates.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'
import { scope } from '../../src/runtime/signals.ts'

async function mount(source: string, name: string) {
  const s = await importCode(compile(source, { file: `${name}.tscl`, target: 'server', clientUrl: `/${name}` }).code, `${name}-s`)
  const c = await importCode(compile(source, { file: `${name}.tscl`, target: 'client' }).code, `${name}-c`)
  document.body.innerHTML = s.render({})
  scope(() => c.attach(document.querySelector('cl-island')!, {})) // as the loader does: [use] runs after the wiring
  return document.querySelector('p') as HTMLElement
}

test('[style.--hue] updates; top set by [use] survives', async () => {
  const p = await mount(`<script lang="ts">
  let hue = state(1)
  const pin = (el: HTMLElement) => { el.style.top = '5px' }
</script>
<p style="margin: 0" [style.--hue]="hue" [style.fontSize]="hue > 1 ? '2em' : null" [use]="pin" (click)="hue = 2">x</p>`, 'own')
  expect(p.style.top).toBe('5px')
  expect(p.style.getPropertyValue('--hue')).toBe('1')
  expect(p.style.fontSize).toBe('')
  p.click()
  expect(p.style.getPropertyValue('--hue')).toBe('2')
  expect(p.style.fontSize).toBe('2em') // camelCase written as font-size
  expect(p.style.top).toBe('5px')
  expect(p.style.margin).toBe('0px') // the written style stays
})

test('a property whose value turns null, false or empty is removed, others stay', async () => {
  const p = await mount(`<script>let on = state(true)</script>
<p [style.color]="on ? 'red' : null" [style.--a]="on && 'x'" [style.top]="on ? '1px' : ''" (click)="on = !on">x</p>`, 'off')
  p.style.left = '3px'
  expect(p.style.color).toBe('red')
  p.click()
  expect(p.style.color).toBe('')
  expect(p.style.getPropertyValue('--a')).toBe('')
  expect(p.style.top).toBe('')
  expect(p.style.left).toBe('3px')
  p.click()
  expect(p.style.color).toBe('red')
})

test('a value ending in !important is set with that priority', async () => {
  const p = await mount(`<script>let c = state('red !important')</script><p [style.color]="c" (click)="c = 'blue'">x</p>`, 'imp')
  expect(p.style.getPropertyValue('color')).toBe('red')
  expect(p.style.getPropertyPriority('color')).toBe('important')
  p.click()
  expect(p.style.getPropertyPriority('color')).toBe('')
  expect(p.style.color).toBe('blue')
})

test('in @for rows, each row sets its own element\'s property', async () => {
  await mount(`<script>let items = state([1, 2])</script>
<ul>@for (n of items; track n) {<li [style.--n]="n" (click)="items = items.map((x) => x * 10)">{{ n }}</li>}</ul>`, 'rows')
  const lis = () => [...document.querySelectorAll('li')] as HTMLElement[]
  expect(lis().map((li) => li.style.getPropertyValue('--n'))).toEqual(['1', '2'])
  lis()[0]!.click()
  expect(lis().map((li) => li.style.getPropertyValue('--n'))).toEqual(['10', '20'])
})

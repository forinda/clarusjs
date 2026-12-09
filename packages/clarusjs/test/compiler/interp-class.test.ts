// @vitest-environment happy-dom
// #831 (6): in class="a {{ x }}", a false, null or undefined part renders nothing (not "false"), concatenation is kept
// (btn-{{ size }}), 0 stays "0"; server and island agree. #1076: a select's [(value)] using $index, with options from a
// nested @for, reads the outer row's $index.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { parse as parseProps } from '../../src/runtime/serialize.ts'
import { importCode } from '../helpers.ts'

let n = 0
const island = async (src: string) => {
  const id = `ic${n++}`
  const s = await importCode(compile(src, { file: 'i.tscl', target: 'server', scope: 'i', clientUrl: '/i.js' }).code, `${id}s`, {}, true)
  const c = await importCode(compile(src, { file: 'i.tscl', target: 'client', scope: 'i' }).code, `${id}c`)
  document.body.innerHTML = s.render({})
  const root = document.querySelector('cl-island')!
  c.attach(root, parseProps(root.getAttribute('p')!))
  return root
}
const html = async (src: string, props: object) => {
  const { code } = compile(src, { file: 'c.tscl', target: 'server', scope: 's', clientUrl: '/c.js' })
  return ((await importCode(code, `ich${n++}`, {}, true)) as { render: (p: object) => string }).render(props)
}

test('class="… {{ x }}": false, null and undefined render nothing; 0 stays "0"; btn-{{ size }} concatenates', async () => {
  const src = '@input wide: unknown\n@input size: unknown\n<div><p class="card {{ wide && \'wide\' }} btn-{{ size }}">x</p></div>'
  expect(await html(src, { wide: false, size: 'sm' })).toContain('<p class="card  btn-sm">')
  expect(await html(src, { wide: true, size: 0 })).toContain('<p class="card wide btn-0">')
  expect(await html(src, { wide: null, size: undefined })).toContain('<p class="card  btn-">')
  // Other attributes keep false as text (only class reads it as "no class").
  expect(await html('@input f: unknown\n<div><p title="a {{ f }}">x</p></div>', { f: false })).toContain('title="a false"')
})

test('class="… {{ x }}" folded with a toggle drops false too', async () => {
  expect(await html('@input on: unknown\n<div><p class="card {{ on }}" [class.x]="on">x</p></div>', { on: false })).toContain('<p class="card">')
})

test('in an island, class="… {{ x }}" updates the same way the server renders it', async () => {
  const root = await island('<script>\n  let wide = state(false)\n  let size = state(0)\n</script>\n<button type="button" class="card {{ wide && \'wide\' }} btn-{{ size }}" (click)="wide = !wide; size = size ? 0 : 1">x</button>\n')
  const b = root.querySelector('button')!
  expect(b.className.split(/\s+/).sort()).toEqual(['btn-0', 'card', 'cl-c-i'])
  b.click()
  expect(b.className.split(/\s+/).sort()).toEqual(['btn-1', 'card', 'cl-c-i', 'wide'])
  b.click()
  expect(b.className.split(/\s+/).sort()).toEqual(['btn-0', 'card', 'cl-c-i'])
})

test('#1076: a select bound with $index, options from a nested @for, reads its own row; replacing the list works', async () => {
  const root = await island(`<script lang="ts">
  let nextId = 1
  const make = (n: number) => Array.from({ length: n }, () => ({ id: nextId++, variant: 'a' }))
  const options = ['a', 'b']
  let rows = state(make(3))
</script>
<div>
  @for (r of rows; track r.id) {
    <select [(value)]="rows[$index].variant">
      @for (o of options; track o) {
        <option [value]="o">{{ o }}</option>
      }
    </select>
  }
  <button type="button" (click)="rows = make(1)">Replace</button>
</div>
`)
  const selects = () => [...root.querySelectorAll('select')]
  const second = selects()[1]!
  second.value = 'b'
  second.dispatchEvent(new Event('change', { bubbles: true }))
  expect(selects().map((s) => s.value)).toEqual(['a', 'b', 'a'])
  expect(selects().map((s) => [...s.options].filter((o) => o.hasAttribute('selected')).map((o) => o.value))).toEqual([['a'], ['b'], ['a']])
  root.querySelector('button')!.click()
  expect(selects().map((s) => s.value)).toEqual(['a'])
})

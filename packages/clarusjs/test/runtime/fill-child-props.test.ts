// @vitest-environment happy-dom
// A stateless child placed in an island's slot content (checkbox-item inside checkbox-group) follows its props when
// the outer island's state changes: ui-site's access example, where View is disabled only while Edit is ticked.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

const group = `<script lang="ts">
  let value = defModel<string[]>(() => [])
  provide('group', { get value() { return value } })
</script>
<div class="g"><slot /></div>
`
const item = `@context group: { value: string[] }
<script lang="ts">
  const { name, disabled = false } = defProps<{ name: string; disabled?: boolean }>()
</script>
<input type="checkbox" [name]="name" [checked]="group.value.includes(name)" [disabled]="disabled" />
`
const page = `@import group from './group.tscl'
@import item from './item.tscl'
<script lang="ts">
  let can = state<string[]>(['view'])
</script>
<div>
  <group [(value)]="can"><item name="view" [disabled]="can.includes('edit')" /><item name="edit" /></group>
  <button class="edit" (click)="can = can.includes('edit') ? can.filter((c) => c !== 'edit') : [...can, 'edit']">edit</button>
</div>
`
afterEach(() => { document.body.innerHTML = '' })

test("a stateless child in an island's slot content follows a prop the outer island's state sets", async () => {
  const gs = compile(group, { file: 'group.tscl', target: 'server', clientUrl: '/group.js' }).code
  const is = compile(item, { file: 'item.tscl', target: 'server' }).code
  const deps = { './group.tscl': gs, './group.tscl?render': gs, './item.tscl': is, './item.tscl?render': is }
  const s = await importCode(compile(page, { file: 'page.tscl', target: 'server', clientUrl: '/page.js' }).code, 'fcp-s', deps)
  const pc = await importCode(compile(page, { file: 'page.tscl', target: 'client' }).code, 'fcp-pc', deps)
  const gc = await importCode(compile(group, { file: 'group.tscl', target: 'client' }).code, 'fcp-gc')
  document.body.innerHTML = s.render({})
  await attachAll(document, async (src) => (src === '/page.js' ? pc : gc))
  const view = () => document.querySelector('input[name="view"]') as HTMLInputElement
  expect(view().disabled).toBe(false)
  ;(document.querySelector('.edit') as HTMLElement).click()
  await new Promise((r) => setTimeout(r, 0))
  expect(view().disabled).toBe(true)
  ;(document.querySelector('.edit') as HTMLElement).click()
  await new Promise((r) => setTimeout(r, 0))
  expect(view().disabled).toBe(false)
  expect(view().checked).toBe(true)
})

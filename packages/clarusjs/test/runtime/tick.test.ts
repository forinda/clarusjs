// @vitest-environment happy-dom
// #1324: an event's writes reach the page after its handlers (#1304), so a handler that un-hides something and then
// focuses it waits with tick(): open = false; await tick(); trigger.focus().
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { tick } from '../../src/runtime/index.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

test('after await tick(), a handler sees its writes on the page: the trigger it un-inerted takes focus', async () => {
  const src = `<script lang="ts">
  import { tick } from 'clarusjs/runtime'
  let open = state(false)
  let seen = state('')
  async function close(root: HTMLElement) {
    open = false
    const trigger = root.querySelector<HTMLElement>('[data-trigger]')!
    const before = trigger.closest('[inert]') ? 'inert' : 'live'
    await tick()
    trigger.focus()
    seen = before + ' then ' + (trigger.closest('[inert]') ? 'inert' : 'live')
  }
</script>
<div class="root"><div [inert]="open"><button type="button" data-trigger (click)="open = true">Open</button></div>
@if (open) {<div role="dialog"><button type="button" class="close" (click)="close($event.currentTarget.closest('.root'))">Close</button></div>}<output>{{ seen }}</output></div>`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, 'tick-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'tick-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  ;(document.querySelector('[data-trigger]') as HTMLElement).click()
  ;(document.querySelector('.close') as HTMLElement).click()
  await new Promise((r) => setTimeout(r))
  expect(document.querySelector('output')!.textContent).toBe('inert then live')
  expect(document.activeElement).toBe(document.querySelector('[data-trigger]'))
})

test('tick() outside an event resolves too', async () => {
  await expect(tick()).resolves.toBeUndefined()
})

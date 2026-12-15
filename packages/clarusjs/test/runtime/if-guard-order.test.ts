// @vitest-environment happy-dom
// #1559: one handler writing what an @if's branch reads and the @if's condition removes the branch without running its
// bindings with the new state, whichever write comes first.
import { afterEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

const island = (writes: string) => `<script lang="ts">
  let open = state(true)
  let cur = state<{ spam: boolean } | undefined>({ spam: true })
</script>
<main>
  @if (open) {
    <p>{{ cur!.spam ? "spam" : "ok" }}</p>
  }
  <button type="button" (click)="${writes}">close</button>
</main>`

test.each([['cur = undefined; open = false', 'g1'], ['open = false; cur = undefined', 'g2']])('#1559: (click)="%s" removes the branch, no error', async (writes, name) => {
  const src = island(writes)
  const s = await importCode(compile(src, { file: `${name}.tscl`, target: 'server', clientUrl: `/${name}.tscl` }).code, `${name}-s`)
  document.body.innerHTML = s.render({})
  const c = await importCode(compile(src, { file: `${name}.tscl`, target: 'client' }).code, `${name}-c`)
  await attachAll(document, async () => c)
  const errors: unknown[] = []
  vi.spyOn(console, 'error').mockImplementation((x) => { errors.push(x) })
  const onError = (e: ErrorEvent) => { errors.push(e.error); e.preventDefault() }
  addEventListener('error', onError)
  expect(document.querySelector('p')?.textContent).toBe('spam')
  ;(document.querySelector('button') as HTMLElement).click()
  removeEventListener('error', onError)
  expect(errors).toEqual([])
  expect(document.querySelector('p')).toBeNull()
})

// An effect() in a component's script runs on the server too, once, while the page renders (state.md): nothing of it
// stays after the request.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

test('#1894: a server render\'s effect runs once, runs its cleanup, and keeps no subscriber to a store after the request', async () => {
  const store = `import { state } from 'clarusjs/runtime'\nexport const count = state(0)\nglobalThis.__seStore = count\n`
  const page = `<script lang="ts">
  import { count } from './store.ts'
  let c = shared(count)
  effect(() => { globalThis.__seRuns = (globalThis.__seRuns ?? 0) + 1; count.get(); return () => { globalThis.__seCleaned = (globalThis.__seCleaned ?? 0) + 1 } })
</script>
<html><head></head><body><p>{{ c }}</p></body></html>
`
  const mod = await importCode(compile(page, { file: 'index.tscl', target: 'server', clientUrl: '/index.tscl' }).code, 'se', { './store.ts': store })
  const h = createHandler({ '/src/pages/index.tscl': async () => mod })
  for (let i = 0; i < 50; i++) expect((await h.fetch(new Request('http://x/'))).status).toBe(200)
  const g = globalThis as any
  expect(g.__seRuns).toBe(50)
  expect(g.__seCleaned).toBe(50)
  const subscribers = g.__seStore.s?.size ?? 0
  g.__seRuns = 0
  g.__seStore.set(1) // a write outside any request (a module timer, a webhook handler)
  expect({ subscribers, rerunsAfterWrite: g.__seRuns }).toEqual({ subscribers: 0, rerunsAfterWrite: 0 })
})

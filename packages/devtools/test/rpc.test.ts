// #2058: src/rpc.ts with import.meta.hot swapped for a fake channel (vitest has no import.meta.hot).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterAll, afterEach, expect, test, vi } from 'vitest'
// Copies of rpc.ts, each a fresh module with its own pending calls, in a temporary folder
const dir = mkdtempSync(resolve(tmpdir(), 'clarus-devtools-rpc-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

type Listener = (data: unknown) => void
function fakeHot() {
  const listeners = new Map<string, Listener[]>()
  const sent: { event: string; data: { id: number } }[] = []
  return {
    sent,
    on(event: string, l: Listener) { listeners.set(event, [...(listeners.get(event) ?? []), l]) },
    send(event: string, data: { id: number }) { sent.push({ event, data }) },
    emit(event: string, data: unknown) { for (const l of listeners.get(event) ?? []) l(data) },
  }
}
async function loadRpc(hot: ReturnType<typeof fakeHot>) {
  const src = readFileSync(resolve(import.meta.dirname, '../src/rpc.ts'), 'utf8').replaceAll('import.meta.hot', ';(globalThis as any).__probeHot').replace('const hot = ;', 'const hot = ')
  const file = resolve(dir, `rpc-${Math.random().toString(36).slice(2)}.ts`)
  writeFileSync(file, src)
  ;(globalThis as any).__probeHot = hot
  return (await import(file)) as typeof import('../src/rpc.ts')
}
afterEach(() => { vi.useRealTimers() })

test('#2058 a call whose reply never comes (server restarted, socket dropped) settles eventually', async () => {
  vi.useFakeTimers()
  const hot = fakeHot()
  const { call } = await loadRpc(hot)
  // rejected (not resolved), and at the minute (#2058 review)
  const p = call('components')
  const failed = expect(p).rejects.toThrow(/no reply to components in 60 s/)
  await vi.advanceTimersByTimeAsync(59_999)
  let settled = false
  p.then(() => { settled = true }, () => { settled = true })
  await Promise.resolve()
  expect(settled, 'settled before the minute').toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  await failed
})

test('#2058 a reply carrying an empty error string rejects instead of resolving undefined', async () => {
  const hot = fakeHot()
  const { call } = await loadRpc(hot)
  const p = call('routes')
  hot.emit('clarusjs:devtools:reply', { id: hot.sent[0]!.data.id, error: '' })
  await expect(p).rejects.toThrow()
})

test('#2058 a call pending when the dev server disconnects rejects', async () => {
  const hot = fakeHot()
  const { call } = await loadRpc(hot)
  const p = call('components')
  hot.emit('vite:ws:disconnect', {})
  await expect(p).rejects.toThrow(/disconnected/)
})

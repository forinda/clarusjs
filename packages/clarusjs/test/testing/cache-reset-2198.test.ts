// @vitest-environment happy-dom
// #2198: cleanup() clears clarusjs/fetch's keyed cache, so the next test's resource fetches with that test's stub
// instead of showing the answer an earlier test cached.
import { expect, test, vi } from 'vitest'
import { resource } from '../../src/fetch/index.ts'
import { scope } from '../../src/runtime/signals.ts'
import { cleanup } from '../../src/testing.ts'

async function load(name: string) {
  const fetcher = vi.fn(async () => name)
  let r!: ReturnType<typeof resource<string>>
  const dispose = scope(() => { r = resource(fetcher, { key: () => ['user', 1] }) })
  await vi.waitFor(() => expect(r.value).toBe(name))
  dispose()
  return fetcher
}

test('a first test caches Ada', async () => {
  expect((await load('Ada')).mock.calls.length).toBe(1)
  cleanup()
})

test('the next test fetches again, with its own stub', async () => {
  expect((await load('Grace')).mock.calls.length).toBe(1)
})

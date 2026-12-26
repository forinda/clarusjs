// @vitest-environment happy-dom
// #838 P4: the page's cache seeds (seed(query, params, value) on the server, in the page data block): a resource on a
// seeded key starts from the seed with no request, and a seed beats an older answer in the tab's cache, not a newer.
import { expect, test, vi } from 'vitest'
import { query } from '../../src/fetch/cache.ts'
import { setData } from '../../src/fetch/index.ts'
import { flush } from './helpers.ts'

const g = globalThis as { __clSeeds?: { at: number; c: [unknown[], unknown][] } }

test('#838 P4: a seeded key is answered from the page, with no request; key(params) is the cache key', async () => {
  const f = vi.fn(async (id: number) => ({ id, from: 'fetch' }))
  const user = query('seed-user', f)
  expect(user.key(7)).toEqual(['seed-user', 7])
  g.__clSeeds = { at: Date.now(), c: [[['seed-user', 7], { id: 7, from: 'page' }]] }
  const r = user.resource(() => 7)
  await flush()
  expect(r.value).toEqual({ id: 7, from: 'page' })
  expect(f).not.toHaveBeenCalled()
})

test("#838 P4: a seed replaces an older answer in the tab's cache, and not one newer than the page", async () => {
  setData(['seed-old'], 'tab')
  g.__clSeeds = { at: Date.now() + 1000, c: [[['seed-old'], 'page']] } // rendered after the tab's answer
  const old = query('seed-old', async () => 'fetched').resource(() => undefined)
  setData(['seed-new'], 'tab')
  g.__clSeeds = { at: 0, c: [[['seed-new'], 'page']] } // rendered before it
  const kept = query('seed-new', async () => 'fetched').resource(() => undefined)
  await flush()
  expect(old.value).toBe('page')
  expect(kept.value).toBe('tab')
})

test('review: an invalidate() after the page arrives is not undone by the page seeds applied later', async () => {
  const { invalidate } = await import('../../src/fetch/index.ts')
  setData(['seed-inv'], 'tab')
  g.__clSeeds = { at: Date.now() + 1000, c: [[['seed-inv'], 'page']] }
  invalidate(['seed-inv']) // before any look-up applied the seeds
  const f = vi.fn(async () => 'fresh')
  const r = query('seed-inv', f).resource(() => undefined)
  await flush()
  expect(f).toHaveBeenCalledTimes(1) // the invalidation stands
  expect(r.value).toBe('fresh')
})

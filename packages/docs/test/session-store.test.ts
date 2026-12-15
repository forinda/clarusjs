// #1587 review: the Auth guide's session store. Overlapping checks: only the latest one's answer counts, success or
// failure, so a stale success can't hide the retry a newer failed check showed.
import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

test('an older check that succeeds after a newer one failed changes nothing', async () => {
  const { refresh, session, unchecked } = await import('../src/stores/session.ts')
  let answerOld!: (r: Response) => void
  vi.stubGlobal('fetch', vi.fn()
    .mockImplementationOnce(() => new Promise<Response>((done) => (answerOld = done)))
    .mockImplementationOnce(async () => { throw new TypeError('offline') }))
  const old = refresh()
  await refresh() // newer, fails
  expect(unchecked.get()).toBe(true)
  answerOld(Response.json({ user: { name: 'Ada' } }))
  await old
  expect([session.get(), unchecked.get()]).toEqual([undefined, true])
})

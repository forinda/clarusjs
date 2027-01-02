// #2203: waitUntilSettled() from clarusjs/testing waits for the work an endpoint left with waitUntil(), and rejects
// with what failed, so a test asserts background work instead of passing while it fails in the log.
import { afterEach, expect, test, vi } from 'vitest'
import { waitUntil } from '../../src/server/wait-until.ts'
import { callEndpoint, waitUntilSettled } from '../../src/testing.ts'

afterEach(() => vi.restoreAllMocks())
const later = <T>(fn: () => T) => new Promise<T>((done, fail) => setTimeout(() => { try { done(fn()) } catch (err) { fail(err) } }, 20))

test('waits for the work an endpoint left running', async () => {
  const sent: string[] = []
  const mod = { POST: () => { waitUntil(later(() => sent.push('mail'))); return new Response('ok') } }
  const res = await callEndpoint(mod, { route: '/signup', method: 'POST' })
  expect(await res.text()).toBe('ok')
  expect(sent).toEqual([])
  await waitUntilSettled()
  expect(sent).toEqual(['mail'])
})

test('rejects with the work that failed, once; the next call starts clean', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const mod = { POST: () => { waitUntil(later(() => { throw new Error('BG FAIL') })); return new Response('ok') } }
  await callEndpoint(mod, { route: '/signup', method: 'POST' })
  await expect(waitUntilSettled()).rejects.toThrow('BG FAIL')
  await expect(waitUntilSettled()).resolves.toBeUndefined()
})

test('several failures reject as one AggregateError', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  waitUntil(later(() => { throw new Error('A') }))
  waitUntil(later(() => { throw new Error('B') }))
  const err = await waitUntilSettled().then(() => undefined, (e: unknown) => e)
  expect(err).toBeInstanceOf(AggregateError)
  expect((err as AggregateError).errors.map((e: Error) => e.message)).toEqual(['A', 'B'])
})

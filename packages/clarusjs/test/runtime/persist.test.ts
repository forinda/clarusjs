// @vitest-environment happy-dom
// #836 P4: persist(store, key, { storage, version }): a store kept across page loads, in localStorage, sessionStorage or
// a cookie; restored on load, written on change, kept in step across tabs, dropped on a version change.
import { afterEach, expect, test, vi } from 'vitest'
import { persist } from '../../src/runtime/persist.ts'
import { state } from '../../src/runtime/signals.ts'

afterEach(() => { localStorage.clear(); sessionStorage.clear(); for (const c of document.cookie.split('; ')) if (c) document.cookie = `${c.split('=')[0]}=; max-age=0; path=/` })
const flush = () => new Promise((r) => setTimeout(r, 0))

test('local: restores the stored value, writes each change, and the initial value is not written', async () => {
  const a = persist(state('light'), 'p-theme')
  await flush()
  expect(localStorage.getItem('p-theme')).toBeNull()
  a.set('dark')
  await flush()
  expect(localStorage.getItem('p-theme')).toBe('[0,"dark"]')
  const b = persist(state('light'), 'p-theme') // the next page load
  expect(b.get()).toBe('dark')
})

test('session storage, and a version: a value stored by another version is dropped', async () => {
  sessionStorage.setItem('p-v', '[1,{"open":true}]')
  expect(persist(state({ open: false }), 'p-v', { storage: 'session', version: 1 }).get()).toEqual({ open: true })
  expect(persist(state({ open: false }), 'p-v', { storage: 'session', version: 2 }).get()).toEqual({ open: false })
  expect(sessionStorage.getItem('p-v')).toBeNull()
})

test('a value that is not what persist() wrote (another app, a hand edit) is ignored', () => {
  localStorage.setItem('p-bad', 'not json')
  expect(persist(state(1), 'p-bad').get()).toBe(1)
  localStorage.setItem('p-bad2', '"plain"')
  expect(persist(state(1), 'p-bad2').get()).toBe(1)
})

test('blocked storage (private mode, a sandboxed frame) leaves the store working, unpersisted', async () => {
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError') })
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
  try {
    const s = persist(state(1), 'p-blocked')
    expect(s.get()).toBe(1)
    s.set(2)
    await flush()
    expect(s.get()).toBe(2)
  } finally { get.mockRestore(); set.mockRestore() }
})

test('another tab: a storage event for the key sets the store; its removal brings back the initial value', () => {
  const s = persist(state('light'), 'p-tabs')
  window.dispatchEvent(new StorageEvent('storage', { key: 'p-tabs', newValue: '[0,"dark"]', storageArea: localStorage }))
  expect(s.get()).toBe('dark')
  window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: '[0,"x"]', storageArea: localStorage }))
  expect(s.get()).toBe('dark')
  window.dispatchEvent(new StorageEvent('storage', { key: 'p-tabs', newValue: null, storageArea: localStorage }))
  expect(s.get()).toBe('light')
})

test('cookie: restored from document.cookie, written as an encoded cookie on change', async () => {
  document.cookie = `p-c=${encodeURIComponent('[0,"dark"]')}; path=/`
  const s = persist(state('light'), 'p-c', { storage: 'cookie' })
  expect(s.get()).toBe('dark')
  s.set('a; b=c')
  await flush()
  expect(document.cookie).toContain(`p-c=${encodeURIComponent('[0,"a; b=c"]')}`)
})

test('a key that is not a cookie name is refused', () => {
  expect(() => persist(state(1), 'a b', { storage: 'cookie' })).toThrow(/cookie name/)
})

test('review: a cookie of another version is expired, not only ignored', () => {
  document.cookie = `p-cv=${encodeURIComponent('[1,"dark"]')}; path=/`
  expect(persist(state('light'), 'p-cv', { storage: 'cookie', version: 2 }).get()).toBe('light')
  expect(document.cookie).not.toContain(encodeURIComponent('[1,"dark"]')) // expired (happy-dom keeps an empty p-cv=; browsers drop it)
})

test("review: another tab's change is applied, not written back (its removal stays removed); later changes here are written", async () => {
  const s = persist(state('light'), 'p-echo')
  window.dispatchEvent(new StorageEvent('storage', { key: 'p-echo', newValue: '[0,"dark"]', storageArea: localStorage }))
  await flush()
  expect(s.get()).toBe('dark')
  expect(localStorage.getItem('p-echo')).toBeNull() // the other tab wrote it there; this one doesn't write it again
  window.dispatchEvent(new StorageEvent('storage', { key: 'p-echo', newValue: null, storageArea: localStorage }))
  await flush()
  expect(s.get()).toBe('light')
  expect(localStorage.getItem('p-echo')).toBeNull() // removed stays removed
  s.set('sepia')
  await flush()
  expect(localStorage.getItem('p-echo')).toBe('[0,"sepia"]')
})

test('review: another tab clearing storage (key null) brings back the initial value, without writing it back', async () => {
  localStorage.setItem('p-clear', '[0,"dark"]')
  const s = persist(state('light'), 'p-clear')
  expect(s.get()).toBe('dark')
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null, storageArea: localStorage }))
  await flush()
  expect(s.get()).toBe('light')
  expect(localStorage.getItem('p-clear')).toBeNull()
})

test('review: an applied storage event is not written back even when its effects run later (inside a batch)', async () => {
  const { batch } = await import('../../src/runtime/signals.ts')
  localStorage.setItem('p-batch', '[0,"dark"]')
  const s = persist(state('light'), 'p-batch')
  localStorage.clear()
  batch(() => window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null, storageArea: localStorage })))
  await flush()
  expect(s.get()).toBe('light')
  expect(localStorage.getItem('p-batch')).toBeNull()
  s.set('sepia') // a change here is still written
  await flush()
  expect(localStorage.getItem('p-batch')).toBe('[0,"sepia"]')
})

test('#1901: a value JSON cannot hold (a BigInt, a cycle) keeps the store working, unsaved, with a warning', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const big = persist(state(1n), 'p-big')
    expect(big.get()).toBe(1n)
    big.set(2n)
    await flush()
    expect(big.get()).toBe(2n)
    expect(localStorage.getItem('p-big')).toBeNull()
    const loop: { self?: unknown } = {}
    loop.self = loop
    const cyc = persist(state<object>({}), 'p-cyc')
    expect(() => cyc.set(loop)).not.toThrow()
    await flush()
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(expect.arrayContaining([expect.stringContaining('p-big'), expect.stringContaining('p-cyc')]))
  } finally { warn.mockRestore() }
})

test("#1902: another tab's value this one can't read (another version, a hand edit) is ignored; only a removed key resets", async () => {
  const a = persist(state('light'), 'p-ver', { version: 2 })
  a.set('dark')
  await flush()
  window.dispatchEvent(new StorageEvent('storage', { key: 'p-ver', newValue: '[1,"old"]', storageArea: localStorage }))
  expect(a.get()).toBe('dark')
  window.dispatchEvent(new StorageEvent('storage', { key: 'p-ver', newValue: 'not json', storageArea: localStorage }))
  expect(a.get()).toBe('dark')
  window.dispatchEvent(new StorageEvent('storage', { key: 'p-ver', newValue: null, storageArea: localStorage }))
  expect(a.get()).toBe('light')
})

test('#1902: a cookie over 4 KB, which browsers drop, is warned about', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const big = persist(state(''), 'p-huge', { storage: 'cookie' })
    big.set('x'.repeat(5000))
    await flush()
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([expect.stringContaining('p-huge')])
  } finally { warn.mockRestore() }
})

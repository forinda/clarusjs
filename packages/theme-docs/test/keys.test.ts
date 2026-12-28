// #914: the theme's localStorage keys are per site, so two docs sites on one origin (user.github.io/a and /b) keep
// their own tab picks and learning progress. A site at the root keeps the key it always had.
import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })
const memory = (entries: Record<string, string> = {}) => {
  const data = new Map(Object.entries(entries))
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data }
}

test('at the root: the keys as before', async () => {
  vi.stubEnv('BASE_URL', '/')
  const { siteKey } = await import('../src/keys.ts')
  expect(siteKey('clarusjs-tabs')).toBe('clarusjs-tabs')
  const { KEY } = await import('../src/progress.ts')
  expect(KEY).toBe('clarusjs-learn')
})

test('under a base: each site its own key', async () => {
  vi.stubEnv('BASE_URL', '/a/')
  const { siteKey } = await import('../src/keys.ts')
  expect(siteKey('clarusjs-tabs')).toBe('clarusjs-tabs:/a/')
  const { KEY } = await import('../src/progress.ts')
  expect(KEY).toBe('clarusjs-learn:/a/')
})

test('under a base, progress saved before under the shared key is read once, then kept under the site key', async () => {
  vi.stubEnv('BASE_URL', '/a/')
  const { load, save, step } = await import('../src/progress.ts')
  const old = { v: 1, steps: { '/learn/a': ['read'] }, done: [], quizzes: {} }
  const storage = memory({ 'clarusjs-learn': JSON.stringify(old) })
  const progress = load(storage)
  expect(progress.steps['/learn/a']).toEqual(['read'])
  save(step(progress, '/learn/a', 'write'), storage)
  expect(JSON.parse(storage.data.get('clarusjs-learn:/a/')!).steps['/learn/a']).toEqual(['read', 'write'])
  expect(storage.data.get('clarusjs-learn')).toBe(JSON.stringify(old)) // the other site's copy stays
})

test('#914 review: under a base, a reset stays reset: the shared key\'s progress isn\'t read back', async () => {
  vi.stubEnv('BASE_URL', '/a/')
  const { load, reset } = await import('../src/progress.ts')
  const old = { v: 1, steps: { '/learn/a': ['read'] }, done: ['/learn/a'], quizzes: {} }
  const storage = memory({ 'clarusjs-learn': JSON.stringify(old) })
  expect(load(storage).done).toEqual(['/learn/a'])
  reset(storage)
  expect(load(storage).done).toEqual([])
  expect(storage.data.get('clarusjs-learn')).toBe(JSON.stringify(old)) // another site's progress is left alone
})

test('#914 review: at the root, a reset removes the key, as before', async () => {
  vi.stubEnv('BASE_URL', '/')
  const { reset } = await import('../src/progress.ts')
  const storage = memory({ 'clarusjs-learn': '{}' })
  reset(storage)
  expect(storage.data.has('clarusjs-learn')).toBe(false)
})

test('#1844 review: the home page is / or the base, as the browser router passes it under a base', async () => {
  vi.stubEnv('BASE_URL', '/docs/')
  const { isHome } = await import('../src/keys.ts')
  expect([isHome('/'), isHome('/docs/'), isHome('/docs'), isHome('/docs/guide')]).toEqual([true, true, true, false])
})

test('siteAddress: a page at the site\'s address, under its base too (#1886 review), never twice', async () => {
  vi.stubEnv('BASE_URL', '/docs/')
  const { siteAddress } = await import('../src/keys.ts')
  expect(siteAddress('https://acme.test', '/guide/next')).toBe('https://acme.test/docs/guide/next')
  expect(siteAddress('https://acme.test/', '/')).toBe('https://acme.test/docs/')
  expect(siteAddress('https://acme.test', '/docs/guide/next')).toBe('https://acme.test/docs/guide/next')
  vi.stubEnv('BASE_URL', '/')
  vi.resetModules()
  const root = await import('../src/keys.ts')
  expect(root.siteAddress('https://acme.test', '/guide/next')).toBe('https://acme.test/guide/next')
  expect(root.siteAddress('https://acme.test', '/')).toBe('https://acme.test')
})

test('siteAddress: an asset base that is a URL (a CDN) moves no page: pages stay at the site\'s root (#1886 review)', async () => {
  vi.stubEnv('BASE_URL', 'https://cdn.example.com/docs/')
  vi.resetModules()
  const { siteAddress } = await import('../src/keys.ts')
  expect(siteAddress('https://acme.test', '/guide/next')).toBe('https://acme.test/guide/next')
})

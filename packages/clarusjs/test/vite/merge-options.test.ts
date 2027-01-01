// mergeOptions: plugins' lists and maps under the app's options. The app wins; two plugins that disagree are an error.
import { expect, test } from 'vitest'
import { frozenCopy, mergeOptions } from '../../src/vite/merge-options.ts'
import type { ClarusOptions } from '../../src/vite/options.ts'

const src = (extension: string) => ({ extension, toTscl: (c: string) => c })
const rule = (name: string) => ({ name, check() {} })

test('lists: the app first, then plugins in order', () => {
  const app: ClarusOptions = { components: { dirs: ['src/components'], libraries: ['@a/ui'] }, env: { server: ['DB'] }, head: { tags: [['meta', { name: 'app' }]] }, layouts: [{ layout: '/src/layouts/site.tscl' }] }
  const merged = mergeOptions(app, [
    { owner: 'p1', options: { components: { dirs: ['src/p1'], libraries: ['@p1/ui'] }, env: { server: ['P1_KEY'], browser: ['VITE_P1'] }, head: { tags: [['meta', { name: 'p1' }]] }, layouts: [{ layout: '/src/layouts/p1.tscl' }], lintRules: [rule('p1/x')], sources: [src('.md')] } },
    { owner: 'p2', options: { components: { dirs: ['src/p2', 'src/p1'] }, env: { server: ['DB', 'P1_KEY'] }, lintRules: [rule('p2/x')] } },
  ])
  expect(merged.components).toEqual({ dirs: ['src/components', 'src/p1', 'src/p2'], libraries: ['@a/ui', '@p1/ui'] })
  expect(merged.env).toEqual({ server: ['DB', 'P1_KEY'], browser: ['VITE_P1'] })
  expect(merged.head!.tags!.map((t) => t[1].name)).toEqual(['app', 'p1'])
  expect(merged.layouts!.map((l) => l.layout)).toEqual(['/src/layouts/site.tscl', '/src/layouts/p1.tscl'])
  expect(merged.lintRules!.map((r) => r.name)).toEqual(['p1/x', 'p2/x'])
  expect(merged.sources!.map((s) => s.extension)).toEqual(['.md'])
})

test("lists: what the app has stays out of plugins' default dirs; an app without components keeps the default folders", () => {
  const merged = mergeOptions({}, [{ owner: 'p1', options: { components: { dirs: ['src/p1'] } } }])
  expect(merged.components!.dirs).toEqual(['src/components', 'src/layouts', 'src/p1'])
})

test('lists: two plugins with the same lint rule, page source or library are an error naming both', () => {
  expect(() => mergeOptions({}, [{ owner: 'p1', options: { lintRules: [rule('x')] } }, { owner: 'p2', options: { lintRules: [rule('x')] } }]))
    .toThrow("clarusjs: p1 and p2 both add lint rule 'x'. Set it in clarusjs() to choose")
  expect(() => mergeOptions({}, [{ owner: 'p1', options: { sources: [src('.md')] } }, { owner: 'p2', options: { sources: [src('.md')] } }]))
    .toThrow("clarusjs: p1 and p2 both add page source '.md'. Set it in clarusjs() to choose")
  expect(() => mergeOptions({}, [{ owner: 'p1', options: { components: { libraries: ['@x/ui'] } } }, { owner: 'p2', options: { components: { libraries: [{ from: '@x/ui', prefix: 'y' }] } } }]))
    .toThrow("clarusjs: p1 and p2 both add component library '@x/ui'. Set it in clarusjs() to choose")
  // The app's own wins: a plugin's same-named entry is dropped
  const merged = mergeOptions({ lintRules: [rule('x')], sources: [src('.md')] }, [{ owner: 'p1', options: { lintRules: [rule('x')], sources: [src('.md')] } }])
  expect(merged.lintRules).toHaveLength(1)
  expect(merged.sources).toHaveLength(1)
})

test('maps: routes and redirects key by key; the app wins; two plugins with different values are an error', () => {
  const merged = mergeOptions({ routes: { '/a/*': 'server' }, redirects: { '/old': '/new' } }, [
    { owner: 'p1', options: { routes: { '/a/*': 'client', '/b/*': 'server' }, redirects: { '/old': '/elsewhere', '/p1': '/p1-new' } } },
    { owner: 'p2', options: { routes: { '/b/*': 'server' } } },
  ])
  expect(merged.routes).toEqual({ '/a/*': 'server', '/b/*': 'server' })
  expect(merged.redirects).toEqual({ '/old': '/new', '/p1': '/p1-new' })
  expect(() => mergeOptions({}, [{ owner: 'p1', options: { redirects: { '/old': '/x' } } }, { owner: 'p2', options: { redirects: { '/old': '/y' } } }]))
    .toThrow("clarusjs: p1 and p2 both set redirects['/old']: '/x' and '/y'. Set it in clarusjs() to choose")
  expect(() => mergeOptions({}, [{ owner: 'p1', options: { routes: { '/b/*': 'server' } } }, { owner: 'p2', options: { routes: { '/b/*': 'client' } } }]))
    .toThrow("clarusjs: p1 and p2 both set routes['/b/*']: 'server' and 'client'. Set it in clarusjs() to choose")
})

test('maps: entries name by name, as routes (#2162: an adapter adds its own program, the Cloudflare worker module)', () => {
  const merged = mergeOptions({ entries: { jobs: 'src/jobs.ts' } }, [
    { owner: 'cf', options: { entries: { 'cloudflare-worker': 'src/worker.ts', jobs: 'src/other.ts' } } },
  ])
  expect(merged.entries).toEqual({ jobs: 'src/jobs.ts', 'cloudflare-worker': 'src/worker.ts' })
  expect(() => mergeOptions({}, [{ owner: 'p1', options: { entries: { a: 'x.ts' } } }, { owner: 'p2', options: { entries: { a: 'y.ts' } } }])).toThrow(/p1.*p2|p2.*p1/)
})

test("headers: header by header, the app wins; two plugins differ: error; the app's headers: false drops theirs", () => {
  const merged = mergeOptions({ headers: { '/*': { 'X-Frame-Options': 'DENY' } } }, [
    { owner: 'p1', options: { headers: { '/*': { 'X-Frame-Options': 'SAMEORIGIN', 'X-P1': '1' }, '/img/*': { 'Cache-Control': 'max-age=60' } } } },
  ])
  expect(merged.headers).toEqual({ '/*': { 'X-Frame-Options': 'DENY', 'X-P1': '1' }, '/img/*': { 'Cache-Control': 'max-age=60' } })
  expect(() => mergeOptions({}, [{ owner: 'p1', options: { headers: { '/*': { 'X-A': '1' } } } }, { owner: 'p2', options: { headers: { '/*': { 'X-A': '2' } } } }]))
    .toThrow("clarusjs: p1 and p2 both set headers['/*']['X-A']: '1' and '2'. Set it in clarusjs() to choose")
  expect(mergeOptions({ headers: false }, [{ owner: 'p1', options: { headers: { '/*': { 'X-A': '1' } } } }]).headers).toBe(false)
})

test("csp: plugins' sources joined per directive, without repeats, only when the app turns CSP on", () => {
  const merged = mergeOptions({ csp: { directives: { 'img-src': ["'self'"] }, reportOnly: true } }, [
    { owner: 'p1', options: { csp: { directives: { 'img-src': ["'self'", 'https://img.example'], 'connect-src': ['https://api.example'] } } } },
  ])
  expect(merged.csp).toEqual({ directives: { 'img-src': ["'self'", 'https://img.example'], 'connect-src': ['https://api.example'] }, reportOnly: true })
  expect(mergeOptions({}, [{ owner: 'p1', options: { csp: { directives: { 'img-src': ['https://x'] } } } }]).csp).toBeUndefined()
})

test("the app's options and the plugins' are left as they were", () => {
  const app: ClarusOptions = { routes: { '/a/*': 'server' }, components: { dirs: ['src/c'] } }
  const plugin = { components: { dirs: ['src/p'] }, routes: { '/b/*': 'server' as const } }
  const before = JSON.stringify([app, plugin])
  mergeOptions(app, [{ owner: 'p', options: plugin }])
  expect(JSON.stringify([app, plugin])).toBe(before)
})

test("review: header names compare without case: the app's wins, two plugins clash, the first spelling is kept", () => {
  const ext = (owner: string, value: string) => ({ owner, options: { headers: { '/*': { 'cache-control': value } } } })
  expect(mergeOptions({ headers: { '/*': { 'Cache-Control': 'private' } } }, [ext('clarusjs-a', 'public')]).headers).toEqual({ '/*': { 'Cache-Control': 'private' } })
  expect(() => mergeOptions({}, [{ owner: 'clarusjs-a', options: { headers: { '/*': { 'Cache-Control': 'public' } } } }, ext('clarusjs-b', 'no-store')]))
    .toThrow("clarusjs: clarusjs-a and clarusjs-b both set headers['/*']['cache-control']")
})

test('review: a null-prototype record is copied and frozen too', () => {
  const rules = Object.assign(Object.create(null), { '/*': { 'x-a': '1' } })
  const copy = frozenCopy({ headers: rules })
  expect(Object.isFrozen(copy.headers)).toBe(true)
  expect(copy.headers).not.toBe(rules)
})

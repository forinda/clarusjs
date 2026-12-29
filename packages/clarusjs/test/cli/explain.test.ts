// #26: `clarusjs explain [route]` prints where each part of a route runs, from dist/clarusjs-manifest.json.
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, test } from 'vitest'
import { explain } from '../../src/cli/explain.ts'
import type { Manifest } from '../../src/vite/manifest.ts'

const manifest: Manifest = {
  version: 1,
  routes: {
    '/': {
      mode: 'static', html: 'index.html', loader: null,
      islands: [
        { component: 'counter', src: 'assets/counter.js', attach: 'load', count: 1, gzip: 300 },
        { component: 'copy', src: 'assets/copy.js', attach: 'interaction', count: 3, gzip: 400 },
      ],
      js: { files: ['assets/loader.js', 'assets/counter.js', 'assets/dom.js', 'assets/copy.js'], gzip: 4710, initialGzip: 4300 },
      css: ['/docs.css'],
    },
    '/about': { mode: 'static', html: 'about/index.html', loader: null, islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [] },
  },
}
function project(m: Manifest = manifest): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-explain-'))
  mkdirSync(resolve(root, 'dist'))
  writeFileSync(resolve(root, 'dist/clarusjs-manifest.json'), JSON.stringify(m))
  return root
}

test('explains one route in plain words', () => {
  const result = explain({ root: project(), route: '/' })
  expect(result.exitCode).toBe(0)
  expect(result.text).toBe([
    '/',
    '  Rendered    at build time, to dist/client/index.html',
    '  Data        no loader',
    '  Islands     counter (0.3 KB, on page load)',
    '              copy ×3 (0.4 KB, on first interaction)',
    '  JavaScript  4.2 KB on page load, 4.6 KB in all (gzip, 4 files)',
    '  CSS         /docs.css',
  ].join('\n'))
  expect(JSON.parse(result.json)).toEqual({ route: '/', ...manifest.routes['/'] })
})

test('a route without islands ships no JavaScript; a trailing slash is fine', () => {
  const result = explain({ root: project(), route: '/about/' })
  expect(result.text).toBe([
    '/about',
    '  Rendered    at build time, to dist/client/about/index.html',
    '  Data        no loader',
    '  Islands     none',
    '  JavaScript  none',
    '  CSS         none',
  ].join('\n'))
})

test('without a route, lists every route', () => {
  const result = explain({ root: project() })
  expect(result.text).toBe([
    'Route   Islands  JS on load  JS in all',
    '/       4        4.2 KB      4.6 KB',
    '/about  0        0 KB        0 KB',
  ].join('\n'))
  expect(JSON.parse(result.json)).toEqual(manifest.routes)
})

test('an unknown route or a missing build is an error that says what to do', () => {
  const unknown = explain({ root: project(), route: '/nope' })
  expect(unknown.exitCode).toBe(1)
  expect(unknown.text).toBe('No route /nope. Routes: /, /about')
  const empty = explain({ root: mkdtempSync(resolve(tmpdir(), 'clarus-explain-')) })
  expect(empty.exitCode).toBe(1)
  expect(empty.text).toMatch(/^No dist\/clarusjs-manifest\.json: run vite build first/)
})

test('the command line runs explain', () => {
  const root = project()
  const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'explain', '/about', '--root', root], { encoding: 'utf8' })
  expect(run.status).toBe(0)
  expect(run.stdout).toContain('  JavaScript  none')
  const json = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'explain', '/', '--root', root, '--json'], { encoding: 'utf8' })
  expect(JSON.parse(json.stdout).islands).toHaveLength(2)
})

test('#31: a route whose load() ran at build says so', () => {
  const root = project()
  const withLoader = { ...manifest, routes: { '/about': { ...manifest.routes['/about']!, loader: 'build' as const } } }
  writeFileSync(resolve(root, 'dist/clarusjs-manifest.json'), JSON.stringify(withLoader))
  expect(explain({ root, route: '/about' }).text).toContain('  Data        load() ran once, at build time')
})

test('#29: a server route is explained as rendered per request', () => {
  const root = project()
  const server = { mode: 'server' as const, html: null, loader: 'request' as const, islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [] }
  writeFileSync(resolve(root, 'dist/clarusjs-manifest.json'), JSON.stringify({ version: 1, routes: { '/account/[id]': server } }))
  expect(explain({ root, route: '/account/[id]' }).text).toBe([
    '/account/[id]',
    '  Rendered    on every request, by dist/server/index.mjs',
    '  Data        load() runs on every request',
    '  Islands     decided per request',
  ].join('\n'))
  expect(explain({ root }).text).toContain('/account/[id]  -        per request')
})

test('#33: a client route is explained as rendered in the browser', () => {
  const root = project()
  const app = { mode: 'client' as const, html: 'app/index.html', loader: 'build' as const, islands: [], js: { files: ['assets/r.js'], gzip: 900, initialGzip: 900 }, css: [] }
  writeFileSync(resolve(root, 'dist/clarusjs-manifest.json'), JSON.stringify({ version: 1, routes: { '/app': app } }))
  const text = explain({ root, route: '/app' }).text
  expect(text).toContain('  Rendered    in the browser, by the router (shell: dist/client/app/index.html)')
  expect(text).toContain('  Data        load() ran once, at build time; fetched as __data.json')
})

test('#472: a route\'s layouts (outermost first) and guards (outer first) are listed', () => {
  const routes: Manifest['routes'] = {
    '/admin/users': {
      mode: 'server', html: null, loader: 'request', islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [],
      layouts: ['src/layouts/site.tscl', 'src/pages/admin/+layout.tscl'], guards: ['src/pages/admin/+guard.ts'],
    },
  }
  const result = explain({ root: project({ version: 1, routes }), route: '/admin/users' })
  expect(result.text).toBe([
    '/admin/users',
    '  Rendered    on every request, by dist/server/index.mjs',
    '  Data        load() runs on every request',
    '  Islands     decided per request',
    '  Layouts     src/layouts/site.tscl',
    '              src/pages/admin/+layout.tscl',
    '  Guards      src/pages/admin/+guard.ts',
  ].join('\n'))
})

test('#1347: a server catch-all is listed by its route, and explains any path it answers', () => {
  const server = { mode: 'server' as const, html: null, loader: null, islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [] }
  const root = project({ version: 1, routes: { ...manifest.routes, '/api/auth/[...auth]': server, '/docs/[[...slug]]': server } })
  expect(explain({ root }).text).toContain('/api/auth/[...auth]  -        per request')
  for (const [path, route] of [['/api/auth/signin/github', '/api/auth/[...auth]'], ['/docs', '/docs/[[...slug]]'], ['/docs/a/b/', '/docs/[[...slug]]']]) {
    const result = explain({ root, route: path })
    expect(result.exitCode, path).toBe(0)
    expect(result.text.split('\n')[0], path).toBe(`${route} (for ${path.replace(/(.)\/$/, '$1')})`)
  }
  expect(explain({ root, route: '/api/auth' }).exitCode).toBe(1)
})

// #1546: --flow traces one navigation to a path, step by step: where each step runs, what it is, its file, and whether
// the navigation went on past it or it answered.
describe('--flow', () => {
  const none = { islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [] }
  const routes: Manifest['routes'] = {
    '/': { mode: 'static', html: 'index.html', loader: null, islands: [{ component: 'counter', src: 'assets/counter.js', attach: 'load', count: 1, gzip: 300 }], js: { files: ['assets/counter.js'], gzip: 300, initialGzip: 300 }, css: [] },
    '/blog/hello': { mode: 'static', html: 'blog/hello/index.html', loader: 'build', ...none, layouts: ['src/pages/blog/+layout.tscl'] },
    '/app': { mode: 'client', html: 'app/index.html', loader: 'build', ...none, layouts: ['src/layouts/app.tscl'] },
    '/admin/[id]': { mode: 'server', html: null, loader: 'request', ...none, layouts: ['src/layouts/site.tscl', 'src/pages/admin/+layout.tscl'], guards: ['src/pages/+guard.ts', 'src/pages/admin/+guard.ts'] },
    '/admin/new': { mode: 'server', html: null, loader: null, ...none, guards: ['src/pages/+guard.ts', 'src/pages/admin/+guard.ts'] },
    '/api/[...rest]': { mode: 'server', html: null, loader: null, ...none, guards: ['src/pages/+guard.ts'] },
  }
  function site(files: string[] = []): string {
    const root = project({ version: 1, routes })
    for (const file of ['src/pages/index.tscl', 'src/pages/blog/[slug].tscl', 'src/pages/blog/[slug].load.ts', 'src/pages/blog/+layout.tscl', 'src/pages/app.tscl', 'src/pages/app.load.ts', 'src/layouts/app.tscl',
      'src/pages/admin/[id].tscl', 'src/pages/admin/[id].load.ts', 'src/pages/admin/new.tscl', 'src/pages/admin/+layout.tscl', 'src/pages/admin/+layout.load.ts', 'src/layouts/site.tscl',
      'src/pages/+guard.ts', 'src/pages/admin/+guard.ts', 'src/pages/api/[...rest].ts', ...files]) {
      mkdirSync(resolve(root, file, '..'), { recursive: true })
      writeFileSync(resolve(root, file), file === 'src/server.ts' ? 'export const handle = async ({ resolve }) => resolve()\n' : file === 'src/pages/api/[...rest].ts' ? 'export const GET = () => new Response()\n' : '')
    }
    return root
  }
  const steps = (root: string, route: string, flow: string) => JSON.parse(explain({ root, route, flow: flow as never }).json).steps as { where: string; kind: string; file: string; outcome: string }[]
  const line = (s: { where: string; kind: string; file: string; outcome: string; note?: string }) => `${s.where} ${s.kind} ${s.file} ${s.outcome}${s.note ? ` (${s.note})` : ''}`

  test('full load of a server page: handle(), the guards outer first, load(), layout loads, then the render answers', () => {
    const root = site(['src/server.ts'])
    expect(steps(root, '/admin/42', 'full').map(line)).toEqual([
      'server handle src/server.ts continued',
      'server guard src/pages/+guard.ts continued',
      'server guard src/pages/admin/+guard.ts continued',
      'server load src/pages/admin/[id].load.ts continued',
      'server layout-load src/pages/admin/+layout.load.ts continued',
      'server render src/layouts/site.tscl continued',
      'server render src/pages/admin/+layout.tscl continued',
      'server render src/pages/admin/[id].tscl answered',
    ])
    const result = explain({ root, route: '/admin/42', flow: 'full' })
    expect(JSON.parse(result.json)).toMatchObject({ route: '/admin/[id]', flow: 'full' })
    expect(result.text.split('\n')[0]).toBe('/admin/[id] (for /admin/42), full load')
    expect(result.text).toContain('  server   guard        src/pages/admin/+guard.ts')
  })

  test("the server's route order: /admin/new is its own page, not /admin/[id]; pages before endpoints", () => {
    expect(steps(site(), '/admin/new', 'full').map(line).at(-1)).toBe('server render src/pages/admin/new.tscl answered')
    expect(steps(site(), '/api/a/b', 'endpoint').map(line)).toEqual([
      'server guard src/pages/+guard.ts continued',
      'server endpoint src/pages/api/[...rest].ts answered',
    ])
  })

  test('#1620: a .tscl in an API folder is a helper component, not a page: the endpoint at its route still answers', () => {
    const root = site(['src/v/[...rest].tscl'])
    const folders = [{ dir: 'src/pages', prefix: '' }, { dir: 'src/v', prefix: '/api', api: true as const }]
    const trace = JSON.parse(explain({ root, route: '/api/a/b', flow: 'endpoint', folders }).json).steps as { file: string }[]
    expect(trace.at(-1)!.file).toBe('src/pages/api/[...rest].ts')
  })

  test('full load of a static page: the host answers with its file; handle() is skipped; its islands attach', () => {
    expect(steps(site(['src/server.ts']), '/', 'full').map(line)).toEqual([
      'server handle src/server.ts skipped',
      'host file dist/client/index.html answered',
      'browser attach assets/counter.js continued',
    ])
  })

  test('fragment navigation: a static page with a fragment file swaps it in; without one, the page loads normally', () => {
    const root = site(['dist/client/blog/hello/index.frag.html'])
    expect(steps(root, '/blog/hello', 'fragment').map(line)).toEqual([
      'browser hook beforeNavigate() continued',
      'host file dist/client/blog/hello/index.frag.html continued',
      'browser hook beforeSwap() continued',
      'browser swap dist/client/blog/hello/index.frag.html answered',
      'browser hook afterSwap() continued',
    ])
    expect(steps(root, '/', 'fragment').map(line)).toEqual([
      'browser hook beforeNavigate() continued',
      'browser swap dist/client/index.frag.html skipped (no fragment file: full page load)',
      'host file dist/client/index.html answered',
      'browser attach assets/counter.js continued',
    ])
  })

  test('fragment navigation to a client route or an endpoint: nothing to swap in, the page loads normally', () => {
    const root = site(['dist/client/blog/hello/index.frag.html'])
    expect(steps(root, '/app', 'fragment').map(line)).toEqual([
      'browser hook beforeNavigate() continued',
      'browser swap /app/index.frag.html skipped (a client route: full page load)',
      'host file dist/client/app/index.html continued',
      'host file dist/client/app/__data.json continued',
      'browser render src/layouts/app.tscl continued',
      'browser render src/pages/app.tscl continued',
      'browser swap src/pages/app.tscl answered',
    ])
    expect(steps(root, '/api/x', 'fragment').map(line)).toEqual([
      'browser hook beforeNavigate() continued',
      'browser swap /api/x/index.frag.html skipped (an endpoint: full page load)',
      'server guard src/pages/+guard.ts continued',
      'server endpoint src/pages/api/[...rest].ts answered',
    ])
  })

  test('fragment navigation to a server page: the server renders it (guards and all), the browser swaps it in', () => {
    const root = site(['dist/client/blog/hello/index.frag.html'])
    expect(steps(root, '/admin/new', 'fragment').map(line)).toEqual([
      'browser hook beforeNavigate() continued',
      'server guard src/pages/+guard.ts continued',
      'server guard src/pages/admin/+guard.ts continued',
      'server render src/pages/admin/new.tscl continued',
      'browser hook beforeSwap() continued',
      'browser swap src/pages/admin/new.tscl answered',
      'browser hook afterSwap() continued',
    ])
  })

  test('client navigation: a client route renders in the browser from its data; anything else loads normally', () => {
    const root = site()
    expect(steps(root, '/app', 'client').map(line)).toEqual([
      'browser hook beforeNavigate() continued',
      'host file dist/client/app/__data.json continued',
      'browser render src/layouts/app.tscl continued',
      'browser render src/pages/app.tscl continued',
      'browser hook beforeSwap() continued',
      'browser swap src/pages/app.tscl answered',
      'browser hook afterSwap() continued',
    ])
    expect(steps(root, '/admin/new', 'client').map(line)).toEqual([
      'browser hook beforeNavigate() continued',
      'browser swap src/pages/admin/new.tscl skipped (not a client route: full page load)',
      'server guard src/pages/+guard.ts continued',
      'server guard src/pages/admin/+guard.ts continued',
      'server render src/pages/admin/new.tscl answered',
    ])
    // A full load of a client route: the shell, then the router renders it.
    expect(steps(root, '/app', 'full').map(line)).toEqual([
      'host file dist/client/app/index.html continued',
      'host file dist/client/app/__data.json continued',
      'browser render src/layouts/app.tscl continued',
      'browser render src/pages/app.tscl continued',
      'browser swap src/pages/app.tscl answered',
    ])
  })

  // #1545: a guarded client route's data is answered per request: handle(), its guards, its load(); then the router.
  test('client route under a guard: the shell is a file, its data comes from the server', () => {
    const root = site(['src/server.ts', 'src/pages/vault.tscl', 'src/pages/vault.load.ts'])
    const data = (loader: 'request' | null) => ({ mode: 'server' as const, html: null, loader, ...none })
    const write = (loader: 'request' | null) => writeFileSync(resolve(root, 'dist/clarusjs-manifest.json'), JSON.stringify({ version: 1, routes: { ...routes, '/vault': { mode: 'client' as const, html: 'vault/index.html', loader: null, ...none, guards: ['src/pages/+guard.ts'] }, '/vault/__data.json': data(loader) } }))
    write('request')
    expect(steps(root, '/vault', 'full').map(line)).toEqual([
      'server handle src/server.ts skipped',
      'host file dist/client/vault/index.html continued',
      'server handle src/server.ts continued',
      'server guard src/pages/+guard.ts continued',
      'server load src/pages/vault.load.ts continued',
      'browser render src/pages/vault.tscl continued',
      'browser swap src/pages/vault.tscl answered',
    ])
    // review: its .load.ts may export entries() only; the data's own entry says whether a load() runs.
    write(null)
    expect(steps(root, '/vault', 'full').map(line)).not.toContain('server load src/pages/vault.load.ts continued')
  })

  test('back: the navigator of the page it goes to (the router for a client route, fragments otherwise)', () => {
    const root = site(['dist/client/blog/hello/index.frag.html'])
    expect(steps(root, '/app', 'back')).toEqual(steps(root, '/app', 'client'))
    expect(steps(root, '/blog/hello', 'back')).toEqual(steps(root, '/blog/hello', 'fragment'))
  })

  test('endpoint: a fetch() of the path; a page answers with its HTML', () => {
    const root = site(['src/server.ts'])
    expect(steps(root, '/api/x', 'endpoint').map(line)).toEqual([
      'server handle src/server.ts continued',
      'server guard src/pages/+guard.ts continued',
      'server endpoint src/pages/api/[...rest].ts answered',
    ])
    expect(steps(root, '/', 'endpoint').map(line)).toEqual(['server handle src/server.ts skipped', 'host file dist/client/index.html answered'])
  })

  // #854 item 1: plain explain on an endpoint describes a handler, not a server page.
  test('#854: explain on an endpoint says its handler answers every request, with its guards, and nothing about islands', () => {
    const result = explain({ root: site(), route: '/api/x' })
    expect(result.exitCode).toBe(0)
    expect(result.text).toBe([
      '/api/[...rest] (for /api/x)',
      '  Endpoint    src/pages/api/[...rest].ts',
      '  Answered    on every request, by its handler (dist/server/index.mjs)',
      '  Guards      src/pages/+guard.ts',
    ].join('\n'))
    expect(JSON.parse(result.json)).toMatchObject({ route: '/api/[...rest]', endpoint: 'src/pages/api/[...rest].ts' })
  })

  // #1590 review: a data file next to an endpoint, on its route, isn't a page: the endpoint is still described.
  test('#854: a file beside an endpoint with its route (api/[...rest].json) leaves it an endpoint', () => {
    const result = explain({ root: site(['src/pages/api/[...rest].json']), route: '/api/x' })
    expect(result.text).toContain('  Endpoint    src/pages/api/[...rest].ts')
    expect(JSON.parse(result.json)).toMatchObject({ endpoint: 'src/pages/api/[...rest].ts' })
  })

  // #1590 review: a Markdown page (@clarusjs/content) on an endpoint's route is served first: it's the page.
  // #1590 review: a Markdown page on an endpoint's route is the page (served first) when the build has it as a page:
  // the server entry names each configured page source by its file.
  const built = (root: string, pages: string[]) => {
    mkdirSync(resolve(root, 'dist/server'), { recursive: true })
    writeFileSync(resolve(root, 'dist/server/index.mjs'), `const pages = {${pages.map((f) => `"/${f}": () => import("./x.js")`).join(',')}}\n`)
  }
  test('#854: a Markdown page the build has on an endpoint\'s route (api/[...rest].md) is the page', () => {
    const root = site(['src/pages/api/[...rest].md'])
    built(root, ['src/pages/api/[...rest].md'])
    const result = explain({ root, route: '/api/x' })
    expect(result.text).not.toContain('Endpoint')
    expect(JSON.parse(result.json).endpoint).toBeUndefined()
  })

  // #1590 review: with @clarusjs/content installed but no Markdown source configured, the .md is data.
  test('#854: a .md the build doesn\'t have as a page (no markdown() source) is data beside the endpoint', () => {
    const root = site(['src/pages/api/[...rest].md'])
    writeFileSync(resolve(root, 'package.json'), JSON.stringify({ devDependencies: { '@clarusjs/content': '*' } }))
    built(root, ['src/pages/index.tscl'])
    expect(JSON.parse(explain({ root, route: '/api/x' }).json)).toMatchObject({ endpoint: 'src/pages/api/[...rest].ts' })
  })

  // #1590 review: a .ts in src/pages exporting no handler is a helper, not an endpoint (the server answers 404).
  test('#854: a helper module (no GET, POST, …) is not described as an endpoint', () => {
    const root = site()
    writeFileSync(resolve(root, 'src/pages/api/[...rest].ts'), 'export const limit = 10\n')
    const result = explain({ root, route: '/api/x' })
    expect(result.text).not.toContain('Endpoint')
    expect(JSON.parse(result.json).endpoint).toBeUndefined()
  })

  // #1590 review: in an export list the exported name is the one after `as`.
  test('#854: export { GET as limit } is a helper; export { answer as GET } an endpoint', () => {
    const root = site()
    writeFileSync(resolve(root, 'src/pages/api/[...rest].ts'), 'const GET = 1\nexport { GET as limit }\n')
    expect(JSON.parse(explain({ root, route: '/api/x' }).json).endpoint).toBeUndefined()
    writeFileSync(resolve(root, 'src/pages/api/[...rest].ts'), 'const answer = () => new Response()\nexport { answer as GET }\n')
    expect(JSON.parse(explain({ root, route: '/api/x' }).json).endpoint).toBe('src/pages/api/[...rest].ts')
  })

  // #1590 review: a type-only export is erased: it answers nothing.
  test('#854: export { type Handler as GET } and export type GET are helpers', () => {
    const root = site()
    for (const src of ['type Handler = () => void\nexport { type Handler as GET }\n', 'type H = 1\nexport type { H as GET }\n', 'export type GET = () => void\n', 'export interface POST {}\n']) {
      writeFileSync(resolve(root, 'src/pages/api/[...rest].ts'), src)
      expect(JSON.parse(explain({ root, route: '/api/x' }).json).endpoint, src).toBeUndefined()
    }
  })

  test('an unknown flow is an error naming the flows', () => {
    const result = explain({ root: site(), route: '/', flow: 'nope' as never })
    expect(result.exitCode).toBe(1)
    expect(result.text).toBe('Unknown flow nope: use full, fragment, back, client or endpoint')
  })

  test('the command line takes --flow and --json', () => {
    const root = site()
    const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
    const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'explain', '/admin/new', '--flow', 'full', '--json', '--root', root], { encoding: 'utf8' })
    expect(run.status).toBe(0)
    expect(JSON.parse(run.stdout).steps.at(-1)).toEqual({ where: 'server', kind: 'render', file: 'src/pages/admin/new.tscl', outcome: 'answered' })
  })
})

test('#1649: a server route lists the islands it may ship; none when it has none', () => {
  const route = (mayShip: string[]) => ({ mode: 'server' as const, html: null, loader: null, islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [], mayShip })
  const root = project({ version: 1, routes: { '/a': route(['src/components/counter.tscl', 'src/components/todo.tscl']), '/b': route([]) } })
  expect(explain({ root, route: '/a' }).text).toContain(['  Islands     may ship src/components/counter.tscl', '              may ship src/components/todo.tscl'].join('\n'))
  expect(explain({ root, route: '/b' }).text).toContain('  Islands     none')
})

test('#1654: an island says why it is one, where the manifest knows', () => {
  const m = structuredClone(manifest)
  m.routes['/']!.islands[0]!.why = { because: 'event', detail: '(click)', at: 'src/components/counter.tscl:13:9' }
  expect(explain({ root: project(m), route: '/' }).text).toContain('  Islands     counter (0.3 KB, on page load): island because of (click) at src/components/counter.tscl:13:9\n              copy ×3 (0.4 KB, on first interaction)\n')
})

// #854·6: a server route whose data comes only from its layout's +layout.load.ts has a loader too (the manifest says
// 'request'), but no load() of its own: explain says whose loaders run, and --flow lists no page load step.
test('#854: a server route with only a layout loader: explain names the layouts\' loaders, --flow no page load()', () => {
  const none = { islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [] }
  const root = project({ version: 1, routes: { '/admin/new': { mode: 'server', html: null, loader: 'request', ...none, layouts: ['src/pages/admin/+layout.tscl'] } } })
  for (const file of ['src/pages/admin/new.tscl', 'src/pages/admin/+layout.tscl', 'src/pages/admin/+layout.load.ts']) {
    mkdirSync(resolve(root, file, '..'), { recursive: true })
    writeFileSync(resolve(root, file), '')
  }
  expect(explain({ root, route: '/admin/new' }).text).toContain("  Data        its layouts' or components' load() runs on every request")
  const steps = (JSON.parse(explain({ root, route: '/admin/new', flow: 'full' }).json).steps as { kind: string; file: string }[]).map((s) => `${s.kind} ${s.file}`)
  expect(steps).toContain('layout-load src/pages/admin/+layout.load.ts')
  expect(steps).not.toContain('load src/pages/admin/new.load.ts')
})

test('#2027: a route named like an object key is no route, and a route without its leading slash is found', () => {
  const root = project()
  for (const route of ['constructor', 'toString', '__proto__']) {
    expect(explain({ root, route }).exitCode).toBe(1)
    expect(explain({ root, route, flow: 'full' }).exitCode).toBe(1)
  }
  expect(explain({ root, route: 'about' }).exitCode).toBe(0)
})

test('#2028: clarusjs check on a folder that doesn\'t exist says so and makes nothing', () => {
  const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
  const missing = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-missing-')), 'nope')
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', missing], { encoding: 'utf8' })
  expect(run.status).toBe(1)
  expect(run.stderr).toContain(`no folder ${missing}`)
  expect(existsSync(missing)).toBe(false)
})

test('#2028 review: with --json, a missing folder still prints [] on stdout', () => {
  const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
  const missing = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-missing-')), 'nope')
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', missing, '--json'], { encoding: 'utf8' })
  expect(run.status).toBe(1)
  expect(JSON.parse(run.stdout)).toEqual([])
  expect(run.stderr).toContain(`no folder ${missing}`)
  expect(existsSync(missing)).toBe(false)
})

// #847·3: a (name) folder leaves the URL but still scopes what's in it: its +guard.ts guards its pages, endpoints and
// client routes' data, and its +config.ts sets its endpoints' body limit, while pages outside the group stay unguarded.
import { expect, test } from 'vitest'
import { createHandler, folderChain, routeFromFile } from '../../src/server/handler.ts'
import type { Folder } from '../../src/server/folders.ts'

const deny = async () => ({ guard: () => new Response('no', { status: 401 }) })
const echo = async ({ request }: { request: Request }) => new Response(String((await request.arrayBuffer()).byteLength))
const app = () => createHandler(
  {
    '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }),
    '/src/pages/(app)/dashboard.tscl': async () => ({ render: () => '<h1>dash</h1>' }),
    '/src/pages/(app)/admin/users.tscl': async () => ({ render: () => '<h1>users</h1>' }),
    '/src/pages/(app)/feed.tscl': async () => ({ render: () => '<h1>feed</h1>' }),
    '/src/pages/(open)/about.tscl': async () => ({ render: () => '<h1>about</h1>' }),
  },
  {
    modes: { '/feed': 'client', '/dashboard': 'server', '/admin/*': 'server', '/about': 'server', '/': 'server' },
    client: { '/feed': '/feed.js' },
    guards: { '/src/pages/(app)/+guard.ts': deny },
    endpoints: {
      '/src/pages/(app)/api/save.ts': async () => ({ POST: echo }),
      '/src/pages/(up)/upload.ts': async () => ({ POST: echo }),
    },
    configs: { '/src/pages/(up)/+config.ts': { config: { bodyLimit: 5000 } } },
    bodyLimit: 1000,
  } as never,
)
const get = (path: string, init?: RequestInit) => app().fetch(new Request(`https://x.test${path}`, init))

test('folderChain has the URL\'s folders in every route folder and the file\'s own, groups included, outer first', () => {
  expect(folderChain('/src/pages/(app)/admin/users.tscl')).toEqual(['src/pages', 'src/pages/(app)', 'src/pages/admin', 'src/pages/(app)/admin', 'src/pages/admin/users', 'src/pages/(app)/admin/users'])
  const folders: Folder[] = [{ dir: 'src/pages', prefix: '' }, { dir: 'src/api', prefix: '/api', api: true }]
  expect(folderChain('/src/pages/(app)/api/x.ts', folders)).toEqual(['src/pages', 'src/pages/(app)', 'src/pages/api', 'src/api', 'src/pages/(app)/api', 'src/pages/api/x', 'src/api/x', 'src/pages/(app)/api/x'])
})

test('a folder\'s +guard.ts guards its URLs whichever group serves them (#1620), and an api folder\'s its prefix', async () => {
  const h = createHandler(
    { '/src/pages/(app)/admin/users.tscl': async () => ({ render: () => '<h1>users</h1>' }) },
    {
      folders: [{ dir: 'src/pages', prefix: '' }, { dir: 'src/api', prefix: '/api', api: true }],
      modes: { '/admin/*': 'server' },
      guards: { '/src/pages/admin/+guard.ts': deny, '/src/api/+guard.ts': deny },
      endpoints: { '/src/pages/(app)/api/x.ts': async () => ({ GET: () => new Response('x') }) },
    } as never,
  )
  expect((await h.fetch(new Request('https://x.test/admin/users'))).status).toBe(401)
  expect((await h.fetch(new Request('https://x.test/api/x'))).status).toBe(401)
})

test('a group\'s +guard.ts guards its pages, its endpoints and its client routes\' data; pages outside it are open', async () => {
  expect((await get('/dashboard')).status).toBe(401)
  expect((await get('/admin/users')).status).toBe(401)
  expect((await get('/feed/__data.json')).status).toBe(401)
  expect((await get('/api/save', { method: 'POST', body: 'x' })).status).toBe(401)
  expect((await get('/about')).status).toBe(200)
  expect((await get('/')).status).toBe(200)
})

test('a group\'s +config.ts sets the body limit of its endpoints', async () => {
  const h = app()
  expect(await h.routeBodyLimit('https://x.test/upload', 'POST')).toBe(5000)
  expect(await h.routeBodyLimit('https://x.test/api/save', 'POST')).toBeUndefined() // the site's
})

test('#1791 review: a file named (report) is a page at /(report); only folders are groups', () => {
  expect(routeFromFile('/src/pages/(report).tscl')).toBe('/(report)')
  expect(routeFromFile('/src/pages/(shop)/(report).ts')).toBe('/(report)')
  expect(routeFromFile('/src/pages/(shop)/index.tscl')).toBe('/')
  expect(routeFromFile('/src/pages/(shop)/cart/index.tscl')).toBe('/cart')
})

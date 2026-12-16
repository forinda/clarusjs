import { describe, expect, it } from 'vitest'
import { guardFiles, routeFromFile } from '../../src/server/handler.ts'
import { folderOf, type Folder } from '../../src/server/folders.ts'
import { resolveFolders } from '../../src/vite/folders.ts'
import { endpointClash } from '../../src/vite/server-entry.ts'

const folders: Folder[] = [
  { dir: 'src/pages', prefix: '' },
  { dir: 'src/marketing', prefix: '/promo' },
  { dir: 'src/api', prefix: '/api', api: true },
  { dir: 'src/uploads', prefix: '/api/uploads', api: true, bodyLimit: 50_000_000 },
]

describe('route folders (#1620)', () => {
  it('maps src/pages as before when no folders are given', () => {
    expect(routeFromFile('/src/pages/index.tscl')).toBe('/')
    expect(routeFromFile('/src/pages/blog/[id].tscl')).toBe('/blog/[id]')
  })

  it("mounts a folder's routes under its prefix", () => {
    expect(routeFromFile('/src/marketing/index.tscl', folders)).toBe('/promo')
    expect(routeFromFile('/src/marketing/a/b.md', folders)).toBe('/promo/a/b')
    expect(routeFromFile('/src/api/items/[id].ts', folders)).toBe('/api/items/[id]')
    expect(routeFromFile('/src/uploads/index.ts', folders)).toBe('/api/uploads')
    expect(routeFromFile('/src/pages/about.tscl', folders)).toBe('/about')
  })

  it('reads a folder outside src, and paths from the app root only', () => {
    expect(folderOf('/lib/src/marketing/x.tscl', folders)).toBeUndefined()
    expect(routeFromFile('/pages/about.tscl', [{ dir: 'pages', prefix: '' }])).toBe('/about')
  })

  it('finds the folder a file is in, and only a whole folder name', () => {
    expect(folderOf('/src/uploads/big.ts', folders)?.bodyLimit).toBe(50_000_000)
    expect(folderOf('/src/pages-old/x.tscl', folders)).toBeUndefined()
  })

  it('chooses guards by URL: every folder whose prefix covers the route, outer first', () => {
    // src/pages/+guard.ts guards the whole site, src/pages/promo/+guard.ts guards /promo/*, whichever folder serves it.
    expect(guardFiles('src/marketing/a/b.tscl', folders).map((names) => names[0])).toEqual([
      'src/pages/+guard.ts',
      'src/pages/promo/+guard.ts', 'src/marketing/+guard.ts',
      'src/pages/promo/a/+guard.ts', 'src/marketing/a/+guard.ts',
      'src/pages/promo/a/b/+guard.ts', 'src/marketing/a/b/+guard.ts',
    ])
    expect(guardFiles('/src/api/items.ts', folders).map((names) => names[0])).toEqual(['src/pages/+guard.ts', 'src/pages/api/+guard.ts', 'src/api/+guard.ts', 'src/pages/api/items/+guard.ts', 'src/api/items/+guard.ts'])
    // And an API folder's guard covers a page at its URL.
    expect(guardFiles('src/pages/api/docs.tscl', folders).map((names) => names[0])).toContain('src/api/+guard.ts')
    // One folder: as before.
    expect(guardFiles('src/pages/blog/index.tscl').map((names) => names[0])).toEqual(['src/pages/+guard.ts', 'src/pages/blog/+guard.ts'])
  })
})

describe('resolveFolders (#1620)', () => {
  it('defaults to src/pages', () => {
    expect(resolveFolders({})).toEqual([{ dir: 'src/pages', prefix: '' }])
  })

  it('normalizes dirs and prefixes, and marks API folders', () => {
    expect(resolveFolders({ pages: [{ dir: './pages/' }, { dir: 'src/marketing', prefix: '/promo/' }], api: { dirs: [{ dir: 'src/api', prefix: '/api', bodyLimit: 5 }] } })).toEqual([
      { dir: 'pages', prefix: '' },
      { dir: 'src/marketing', prefix: '/promo' },
      { dir: 'src/api', prefix: '/api', api: true, bodyLimit: 5 },
    ])
  })

  it('refuses folders it cannot route', () => {
    expect(() => resolveFolders({ pages: [] })).toThrow(/pages: at least one folder/)
    expect(() => resolveFolders({ pages: [{ dir: '../x' }] })).toThrow(/inside the app root/)
    expect(() => resolveFolders({ pages: [{ dir: '/abs' }] })).toThrow(/inside the app root/)
    expect(() => resolveFolders({ pages: [{ dir: 'src/pages' }], api: { dirs: [{ dir: 'src/pages/api' }] } })).toThrow(/src\/pages and src\/pages\/api overlap/)
    expect(() => resolveFolders({ pages: [{ dir: 'src/pages', prefix: 'promo' }] })).toThrow(/prefix "promo"/)
    expect(() => resolveFolders({ pages: [{ dir: 'src/pages', prefix: '/[id]' }] })).toThrow(/prefix "\/\[id\]"/)
    expect(() => resolveFolders({ api: { dirs: [{ dir: 'src/api', bodyLimit: -1 }] } })).toThrow(/bodyLimit/)
    // A dir that normalizes to the root, a prefix with . or .. segments (the URL parser drops them), glob syntax in a dir.
    for (const dir of ['./', 'a/../', '.'] ) expect(() => resolveFolders({ pages: [{ dir }] })).toThrow(/inside the app root/)
    for (const prefix of ['/a/../b', '/./b', '/b/..']) expect(() => resolveFolders({ pages: [{ dir: 'src/pages', prefix }] })).toThrow(/prefix/)
    expect(resolveFolders({ pages: [{ dir: 'src/pages', prefix: '/v1.0' }] })[0]!.prefix).toBe('/v1.0')
    for (const dir of ['src/api[1]', 'src/*', 'src/{a,b}', 'src/a?']) expect(() => resolveFolders({ api: { dirs: [{ dir }] } })).toThrow(/letters/)
  })
})

describe('endpointClash (#1620)', () => {
  const folders: Folder[] = [{ dir: 'src/pages', prefix: '' }, { dir: 'src/api', prefix: '/api', api: true }]
  it('a param and a catch-all at one place are different routes; renamed params or catch-alls are the same', () => {
    expect(endpointClash(['src/pages/api/items/[id].ts', 'src/pages/api/items/[...path].ts'], folders)).toBeUndefined()
    expect(endpointClash(['src/pages/api/items/[id].ts', 'src/api/items/[key].ts'], folders)).toMatch(/both the endpoint/)
    expect(endpointClash(['src/pages/api/[...a].ts', 'src/api/[...b].ts'], folders)).toMatch(/both the endpoint/)
    expect(endpointClash(['src/pages/api/[[...a]].ts', 'src/api/[[...b]].ts'], folders)).toMatch(/both the endpoint/)
  })
})

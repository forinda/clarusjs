// #1347: the build's own route matching (links, redirects, flat pages) takes catch-alls as the router does.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { routeToFile, writeFlatPages } from '../../src/vite/build.ts'
import { checkLinks } from '../../src/vite/links.ts'
import { checkRedirects } from '../../src/vite/redirects.ts'

test('a link to a path under a server catch-all is a page', () => {
  const out = mkdtempSync(resolve(tmpdir(), 'clarus-catch-all-links-'))
  writeFileSync(resolve(out, 'index.html'), '<a href="/api/auth/signin/github">in</a><a href="/docs">docs</a>')
  expect(checkLinks({ outDir: out, routes: ['/'], serverRoutes: ['/api/auth/[...auth]', '/docs/[[...slug]]'], clientRoutes: [], base: '/' })).toEqual([])
  expect(checkLinks({ outDir: out, routes: ['/'], serverRoutes: ['/api/auth/[...auth]'], clientRoutes: [], base: '/' }).map((i) => i.href)).toEqual(['/docs'])
})

test('a redirect from a path a catch-all page answers is refused', () => {
  expect(() => checkRedirects({ '/docs/old/page': '/new' }, ['/docs/[...slug]'])).toThrow("redirects['/docs/old/page']: /docs/old/page is a page")
  expect(() => checkRedirects({ '/docs': '/new' }, ['/docs/[...slug]'])).not.toThrow()
  expect(() => checkRedirects({ '/docs': '/new' }, ['/docs/[[...slug]]'])).toThrow('/docs is a page')
})

test('a page named index is not copied flat when a server catch-all answers its folder', () => {
  const out = mkdtempSync(resolve(tmpdir(), 'clarus-catch-all-flat-'))
  const routes = ['/x/index', '/z/index']
  for (const r of routes) { mkdirSync(resolve(out, routeToFile(r), '..'), { recursive: true }); writeFileSync(resolve(out, routeToFile(r)), r) }
  writeFlatPages(out, routes, ['/x/[[...rest]]', '/z/[...rest]'])
  expect(existsSync(resolve(out, 'x/index.html'))).toBe(false) // /x is the catch-all's folder: the server answers it
  expect(existsSync(resolve(out, 'z/index.html'))).toBe(true) // [...rest] needs a segment: /z is the page's
})

test('#1857 review: a page named index never overwrites the page its copy would land on', () => {
  const out = mkdtempSync(resolve(tmpdir(), 'clarus-flat-own-'))
  const routes = ['/guide', '/guide/index']
  for (const r of routes) { mkdirSync(resolve(out, routeToFile(r), '..'), { recursive: true }); writeFileSync(resolve(out, routeToFile(r)), r) }
  writeFlatPages(out, routes, [], () => false) // nothing public or plugin-written: only the build's own pages to keep
  expect(readFileSync(resolve(out, 'guide/index.html'), 'utf8')).toBe('/guide')
  expect(readFileSync(resolve(out, 'guide.html'), 'utf8')).toBe('/guide')
})

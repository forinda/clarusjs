// #1347: each adapter sends a catch-all route's paths, at any depth, to the server function.
import { expect, test } from 'vitest'
import { parseRoute } from 'clarusjs/plugin'
import { cloudflareRoutes as cf } from '../src/cloudflare.ts'
import { netlifyPaths as np } from '../src/netlify.ts'
import { vercelSource as vs } from '../src/vercel.ts'

const netlifyPaths = (route: string, fragments?: boolean) => np(parseRoute(route), fragments)
const vercelSource = (route: string, prefix: string, fragments?: boolean) => vs(parseRoute(route), prefix, fragments)
const cloudflareRoutes = (route: string, prefix: string, fragments?: boolean) => cf(parseRoute(route), prefix, fragments)

const URLPattern = (globalThis as { URLPattern?: new (init: { pathname: string }) => { test(input: { pathname: string }): boolean } }).URLPattern
const netlifyHits = (route: string, path: string) => netlifyPaths(route, true).some((p) => new URLPattern!({ pathname: p }).test({ pathname: path }))

test('Netlify: [...rest] is :rest+, [[...rest]] :rest* (URLPattern), with the slash and fragment forms', () => {
  expect(netlifyPaths('/docs/[...slug]')).toEqual(['/docs/:slug+', '/docs/:slug+/'])
  expect(netlifyPaths('/docs/[[...slug]]', true)).toEqual(['/docs/:slug*', '/docs/:slug*/', '/docs/:slug*/index.frag.html'])
  expect(netlifyPaths('/x/[...$rest]')).toEqual(['/x/:p0+', '/x/:p0+/'])
  expect(netlifyPaths('/[[...all]]')).toEqual(['/:all*', '/:all*/'])
})

test.runIf(URLPattern)('Netlify: the paths match what the router matches', () => {
  for (const path of ['/docs/a', '/docs/a/b/c', '/docs/a/b/', '/docs/a/index.frag.html']) expect(netlifyHits('/docs/[...slug]', path), path).toBe(true)
  for (const path of ['/docs', '/docs/', '/elsewhere/a']) expect(netlifyHits('/docs/[...slug]', path), path).toBe(false)
  for (const path of ['/docs', '/docs/', '/docs/a/b']) expect(netlifyHits('/docs/[[...slug]]', path), path).toBe(true)
  for (const path of ['/', '/a', '/a/b/']) expect(netlifyHits('/[[...all]]', path), path).toBe(true)
})

test('Vercel: [...rest] is .+ after its slash, [[...rest]] that or nothing', () => {
  const hits = (route: string, path: string) => new RegExp(vercelSource(route, '', true)).test(path)
  expect(vercelSource('/docs/[...slug]', '')).toBe('^/docs/[^/]+(?:/[^/]+)*/?$')
  for (const path of ['/docs/a', '/docs/a/b/c', '/docs/a/b/', '/docs/a/index.frag.html']) expect(hits('/docs/[...slug]', path), path).toBe(true)
  for (const path of ['/docs', '/docs/', '/docsx/a']) expect(hits('/docs/[...slug]', path), path).toBe(false)
  for (const path of ['/docs', '/docs/', '/docs/a/b']) expect(hits('/docs/[[...slug]]', path), path).toBe(true)
  for (const path of ['/', '/a/b']) expect(hits('/[[...all]]', path), path).toBe(true)
  expect(new RegExp(vercelSource('/[...all]', '/base')).test('/base/a/b')).toBe(true)
  expect(new RegExp(vercelSource('/[...all]', '/base')).test('/base')).toBe(false)
})

test('Cloudflare: a catch-all is /* (Pages has no one-segment wildcard); [[...rest]] adds its folder', () => {
  expect(cloudflareRoutes('/docs/[...slug]', '')).toEqual(['/docs/*'])
  expect(cloudflareRoutes('/docs/[[...slug]]', '/base')).toEqual(['/base/docs', '/base/docs/*'])
  expect(cloudflareRoutes('/[[...all]]', '')).toEqual(['/*'])
})

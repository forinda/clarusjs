// #2054: Vercel reads _redirects' splats, placeholders, rewrites and forced lines.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import clarusjs from 'clarusjs/vite'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import vercel from '../src/vercel.ts'
import { quiet, site } from './helpers.ts'

test('#2054 vercel: _redirects splats, placeholders, rewrites and forced lines become working routes', async () => {
  const app = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/about.tscl': '<h1>About</h1>',
    'src/pages/account/[id].tscl': '<h1>Account</h1>',
    'public/_redirects': ['# moved pages', '/blog/* /news/:splat 301', '/posts/:id /p/:id 302', '/forced /about 301!', '/app/* /index.html 200', '/old /new#section 302 # a comment', '/alias /account/7 200'].join('\n') + '\n',
  }, 'probe-vercel-')
  await (await createBuilder({ root: app, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/account/*': 'server' } }), vercel()] })).buildApp()
  const config = JSON.parse(readFileSync(resolve(app, '.vercel/output/config.json'), 'utf8')) as { routes: { src?: string; status?: number; headers?: Record<string, string>; dest?: string }[] }
  const match = (path: string) => config.routes.find((r) => r.src && new RegExp(r.src).test(path) && (r.status || r.dest))
  const blog = match('/blog/2024/hello')
  expect(blog?.status).toBe(301)
  expect(blog?.headers?.Location?.replace(/\$(\d)/g, (_, i) => new RegExp(blog!.src!).exec('/blog/2024/hello')![Number(i)]!)).toBe('/news/2024/hello')
  const post = match('/posts/7')
  expect(post?.status).toBe(302)
  expect(post?.headers?.Location).toBe('/p/$1')
  const forced = match('/forced')
  expect(forced?.status).toBe(301)
  // a 200 line is a rewrite: no Location, no 200-with-redirect
  const app200 = match('/app/x')
  expect(app200?.headers?.Location).toBeUndefined()
  // #2054 review: served where Vercel serves the file (overrides: index.html is /)
  expect(app200?.dest).toBe('/')
  // a # inside a target is the target's; a field starting with # is a comment
  const old = match('/old')
  expect([old?.status, old?.headers?.Location]).toEqual([302, '/new#section'])
  // a rewrite to a page the function renders is left out: the function would see the alias' path
  expect(match('/alias')).toBeUndefined()
}, 120_000)

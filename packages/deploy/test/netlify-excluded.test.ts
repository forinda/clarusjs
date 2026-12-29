// #2055: Netlify's excludedPath patterns are valid URLPatterns matching their literal paths.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import clarusjs from 'clarusjs/vite'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import netlify from '../src/netlify.ts'
import { quiet, site } from './helpers.ts'

test('#2055 netlify, server-rendered 404: each excludedPath is a valid URLPattern matching its redirect\'s literal path', async () => {
  const app = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/404.tscl': '<h1>Lost</h1>',
    'public/_redirects': '/wiki/Foo_(bar) /x 301\n',
  }, 'probe-netlify-')
  await (await createBuilder({ root: app, configFile: false, customLogger: quiet, plugins: [
    clarusjs({ routes: { '/*': 'static', '/404': 'server' }, redirects: { '/c++': '/about' } }),
    netlify(),
  ] })).buildApp()
  const fn = await import(`${pathToFileURL(resolve(app, '.netlify/v1/functions/clarusjs-server.mjs')).href}?t=${Date.now()}`)
  const excluded: string[] = fn.config.excludedPath
  expect(excluded).toEqual(expect.arrayContaining(['/c\\+\\+', '/wiki/Foo_\\(bar\\)']))
  // URLPattern is global from Node 24 (Netlify's runtime has it): checked where it is
  if (typeof URLPattern === 'undefined') return
  for (const [p, literal] of [[excluded.find((e) => e.startsWith('/c')), '/c++'], [excluded.find((e) => e.startsWith('/wiki')), '/wiki/Foo_(bar)']] as const) {
    expect(p, `an excludedPath for ${literal}`).toBeDefined()
    let pattern: URLPattern | undefined
    try { pattern = new URLPattern({ pathname: p }) } catch {}
    expect(pattern, `${p} is a valid URLPattern`).toBeDefined()
    expect(pattern!.test({ pathname: new URL(literal, 'https://x').pathname }), `${p} matches ${literal}`).toBe(true)
  }
}, 120_000)


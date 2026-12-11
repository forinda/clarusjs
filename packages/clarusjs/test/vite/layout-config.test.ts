// #847: the plugin's `layouts` option, as a JavaScript config may write it: its patterns are checked like `routes`, a
// pattern that matches no page is said, and a layout twice in a page's chain (or two that render <html>) too.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import type { ClarusOptions } from '../../src/vite/options.ts'

type Layouts = NonNullable<ClarusOptions['layouts']>

test('#847: layout include and exclude patterns are checked as routes are, naming the option', () => {
  const at = (layouts: unknown) => { try { clarusjs({ layouts: layouts as Layouts }); return '' } catch (e) { return (e as Error).message } }
  expect(at([{ layout: '/src/layouts/a.tscl', include: ['docs/*'] }])).toBe('clarusjs: layouts[0].include pattern "docs/*" must start with /')
  expect(at([{ layout: '/src/layouts/a.tscl' }, { layout: '/src/layouts/b.tscl', exclude: ['/a/*/b'] }])).toBe('clarusjs: layouts[1].exclude pattern "/a/*/b" may only use * as its last segment')
  expect(at([{ layout: '/src/layouts/a.tscl', include: '/docs/*' }])).toBe("clarusjs: layouts[0].include must be a list of route patterns, such as ['/docs/*']")
  expect(at([{ layout: '/src/layouts/a.tscl', include: [3] }])).toBe('clarusjs: layouts[0].include pattern 3 must start with /')
  expect(at([{ layout: '/src/layouts/a.tscl', include: ['/docs/*', '/'], exclude: ['/docs/old'] }])).toBe('')
})

function app(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-layout-config-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

async function dev(root: string, layouts: Layouts) {
  const warnings: string[] = []
  const logger = { info() {}, warn: (m: string) => { warnings.push(m) }, warnOnce: (m: string) => { warnings.push(m) }, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const s = await createServer({ root, configFile: false, customLogger: logger, plugins: [clarusjs({ layouts })], server: { port: 0 } })
  await s.listen()
  const address = s.httpServer!.address()
  return { s, warnings, url: `http://localhost:${typeof address === 'object' && address ? address.port : 0}` }
}

const SHELL = '<!doctype html>\n<html><head><title>T</title></head><body><slot /></body></html>\n'

test('#847: a layout pattern that matches no page is said, once each', async () => {
  const root = app({ 'src/layouts/site.tscl': '<div class="site"><slot /></div>\n', 'src/pages/index.tscl': '<h1>Home</h1>\n', 'src/pages/docs/intro.tscl': '<h1>Intro</h1>\n' })
  const { s, warnings } = await dev(root, [{ layout: '/src/layouts/site.tscl', include: ['/docs/*', '/blog/*'], exclude: ['/docs/old', '/docs/intro'] }])
  try {
    expect(warnings.filter((w) => w.includes('matches no page'))).toEqual([
      'clarusjs: layouts[0].include pattern "/blog/*" matches no page',
      'clarusjs: layouts[0].exclude pattern "/docs/old" matches no page',
    ])
  } finally {
    await s.close()
  }
}, 30_000)

test('#847: a layout twice in a page\'s chain wraps it once, and is said', async () => {
  const root = app({
    'src/layouts/site.tscl': '<div class="site"><slot /></div>\n',
    'src/pages/+layout.tscl': '<div class="folder"><slot /></div>\n',
    'src/pages/index.tscl': '<h1>Home</h1>\n',
  })
  const { s, warnings, url } = await dev(root, [
    { layout: '/src/layouts/site.tscl' },
    { layout: './src/layouts/site.tscl' },
    { layout: '/src/pages/+layout.tscl' },
  ])
  try {
    const html = await (await fetch(`${url}/`)).text()
    expect(html.match(/class="[^"]*\bsite\b/g)).toHaveLength(1)
    expect(html.match(/class="[^"]*\bfolder\b/g)).toHaveLength(1)
    expect(warnings.filter((w) => w.includes('twice'))).toEqual([
      "clarusjs: /src/layouts/site.tscl is in the layouts of / twice (in the plugin's layouts twice, or there and as a folder layout): it wraps the page once",
      "clarusjs: /src/pages/+layout.tscl is in the layouts of / twice (in the plugin's layouts twice, or there and as a folder layout): it wraps the page once",
    ])
  } finally {
    await s.close()
  }
}, 30_000)

test('#847: two layouts of a page that both render <html> are said, naming both', async () => {
  const root = app({
    'src/layouts/shell.tscl': SHELL,
    'src/pages/+layout.tscl': '<html><body><slot /></body></html>\n',
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/pages/about.tscl': '<h1>About</h1>\n',
  })
  const { s, warnings } = await dev(root, [{ layout: '/src/layouts/shell.tscl' }])
  try {
    expect(warnings.filter((w) => w.includes('<html>'))).toEqual([
      'clarusjs: /src/layouts/shell.tscl and /src/pages/+layout.tscl both render <html>, so / (and 1 more page) nests one document in another: keep <html> in the outermost layout only',
    ])
  } finally {
    await s.close()
  }
}, 30_000)

test('#1125: a full-document layout inside another layout is said, naming both and the fix', async () => {
  const root = app({
    'src/layouts/site.tscl': '<div class="site"><slot /></div>\n',
    'src/pages/+layout.tscl': '<!DOCTYPE html><html><head><title>x</title></head><body><slot /></body></html>\n',
    'src/pages/index.tscl': '<h1>Home</h1>\n',
  })
  const { s, warnings } = await dev(root, [{ layout: '/src/layouts/site.tscl' }])
  try {
    expect(warnings.filter((w) => w.includes('<html>'))).toEqual([
      'clarusjs: /src/pages/+layout.tscl renders <html> but /src/layouts/site.tscl wraps it, so / gets content before <html> (unstyled first paint, no view transitions): render /src/layouts/site.tscl inside its <body> instead, or drop it from the layouts option (https://clarusjs.com/guide/layouts#the-document-goes-outermost)',
    ])
  } finally {
    await s.close()
  }
}, 30_000)

test('#847: a build says each layout warning once', async () => {
  const root = app({ 'src/layouts/site.tscl': '<div class="site"><slot /></div>\n', 'src/pages/index.tscl': '<h1>Home</h1>\n' })
  const warnings: string[] = []
  const logger = { info() {}, warn: (m: string) => { warnings.push(m) }, warnOnce: (m: string) => { warnings.push(m) }, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs({ layouts: [{ layout: '/src/layouts/site.tscl', include: ['/blog/*', '/'] }, { layout: '/src/layouts/site.tscl' }] })] })).buildApp()
  expect(warnings.filter((w) => w.includes('matches no page'))).toHaveLength(1)
  expect(warnings.filter((w) => w.includes('twice'))).toHaveLength(1)
}, 60_000)

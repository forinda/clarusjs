// #456: folder and config layouts. The plugin gives the compiler a page's layouts (outermost first); the compiler
// wraps the page's template in them, so the page's own nodes keep their places (errors stay located).
import { expect, test } from 'vitest'
import { ClarusError, compile } from '../../src/compiler/index.ts'
import { parse } from '../../src/compiler/parse.ts'
import { importCode, unscoped } from '../helpers.ts'

const SITE = '<html><body><header>{{ path }}</header><slot /></body></html>\n@input path: string = \'\'\n'
const ADMIN = '<div class="admin"><aside><slot name="aside">menu</slot></aside><main><slot /></main></div>\n'
const opts = { file: 'src/pages/admin/users.tscl', target: 'server' as const, clientUrl: '/x.js', scope: 's', layouts: ['./site.tscl', './admin.tscl'] }
const load = async (page: string, extra = {}) => importCode(compile(page, { ...opts, ...extra }).code, 'layouts', {
  './site.tscl': compile(SITE, { file: 'site.tscl', target: 'server', scope: 's' }).code,
  './admin.tscl': compile(ADMIN, { file: 'admin.tscl', target: 'server', scope: 's' }).code,
})

test('a page is wrapped in its layouts, outermost first; they get the route\'s path and params', async () => {
  const { render } = await load('<h1>Users</h1>\n')
  const html = unscoped(await render({}, undefined, { route: { path: '/admin/users', params: {} } }))
  expect(html).toBe('<html><body><header>/admin/users</header><div class="admin"><aside>menu</aside><main><h1>Users</h1></main></div></body></html>')
})

test('a page\'s top-level @slot fill goes to its innermost layout', async () => {
  const { render } = await load("@slot('aside') {<nav>users menu</nav>}\n<h1>Users</h1>\n")
  expect(unscoped(await render({}, undefined, { route: { path: '/admin/users', params: {} } }))).toContain('<aside><nav>users menu</nav></aside>')
})

test('@layout none: the page renders without its folder and config layouts', async () => {
  expect(parse('@layout none\n<p>x</p>\n', 'x.tscl').layout).toBe('none')
  const { render } = await load('@layout none\n<h1>Sign in</h1>\n')
  expect(unscoped(await render({}))).toBe('<h1>Sign in</h1>')
})

test('errors at their place: an island page filling its layouts\' slots, one rendered in the browser, an unknown @layout value', () => {
  const at = (src: string, extra = {}) => { try { compile(src, { ...opts, ...extra }); return '' } catch (e) { return e instanceof ClarusError ? e.message : String(e) } }
  const island = '<script>\n  let n = state(0)\n</script>\n'
  expect(at(island + "@slot('aside') {<nav>menu</nav>}\n<p>{{ n }}</p>\n")).toMatch(/users\.tscl:4:1 .*island page.*can't fill its layouts' slots/)
  expect(at(island + '<p>{{ n }}</p>\n', { renderImports: true })).toMatch(/users\.tscl:1:1 .*island.*rendered in the browser.*@layout none/)
  expect(at('@layout nope\n<p></p>\n')).toMatch(/users\.tscl:1:1 .*@layout only takes none/)
})

test('a page whose script only declares (imports, types, props()) is static: its layouts wrap it, even in a client route', async () => {
  const src = `<script lang="ts">\n  import type { Step } from './tour.ts'\n  const props = defProps<{ step: string; current?: Step }>()\n</script>\n<p>Step {{ props.step }}</p>\n`
  expect(() => compile(src, { ...opts, renderImports: true })).not.toThrow()
  expect(compile(src, { ...opts, target: 'client' }).code.trim()).toBe('export {}')
  expect(unscoped(await (await load(src)).render({ step: '2' }))).toContain('<main><p>Step 2</p></main>') // inside the layouts
})

// #472: an island page (a <script> of its own) gets its layouts around the island, not inside it: the layouts stay
// server HTML, and the island is the page's own markup, with its props from load().
test('an island page is wrapped in its layouts, outside the island; its props reach it', async () => {
  const page = '@input start: number = 0\n<script>\n  let n = state(start)\n</script>\n<button (click)="n++">{{ n }}</button>\n'
  const { render } = await load(page)
  const html = unscoped(await render({ start: 5 }, undefined, { route: { path: '/admin/users', params: {} } }))
  expect(html).toMatch(/^<html><body><header>\/admin\/users<\/header><div class="admin"><aside>menu<\/aside><main><cl-island c="users" src="\/x\.js" p="\{&quot;start&quot;:5\}"[^>]*><button[^>]*>.*5.*<\/button><\/cl-island><\/main><\/div><\/body><\/html>$/)
  // The browser's module is the page's own: no layout in it.
  const client = compile(page, { ...opts, target: 'client' }).code
  expect(client).not.toContain('admin')
  expect(client).toContain('export { __cl_attach as attach }')
})

test('#847: a folder layout without the slot a page fills is named by its file, not <+layout>', async () => {
  const layout = '<main><slot /></main>\n'
  const render = async (file: string) => (await importCode(compile(layout, { file, target: 'server' }).code, 'layout-slot')).render
  for (const file of ['/home/me/site/src/pages/admin/+layout.tscl', 'src/pages/admin/+layout.tscl', 'C:\\site\\src\\pages\\admin\\+layout.tscl']) {
    const r = await render(file)
    expect(() => r({}, { top: () => 'x' })).toThrow('[clarusjs] src/pages/admin/+layout.tscl has no slot "top"')
  }
  const root = await render('/home/me/site/src/pages/+layout.tscl')
  expect(() => root({}, { top: () => 'x' })).toThrow('[clarusjs] src/pages/+layout.tscl has no slot "top"')
  // a component keeps its tag's name
  const card = await render('src/components/card.tscl')
  expect(() => card({}, { top: () => 'x' })).toThrow('[clarusjs] <card> has no slot "top"')
})

test('#847: @layout in a folder layout (+layout.tscl) is a located error, not ignored', () => {
  const source = '<div><slot /></div>\n@layout none\n'
  for (const file of ['src/pages/docs/+layout.tscl', 'C:\\app\\src\\pages\\+layout.tscl']) {
    for (const target of ['server', 'client'] as const) {
      let err: unknown
      try { compile(source, { file, target, scope: 's' }) } catch (e) { err = e }
      expect(err).toBeInstanceOf(ClarusError)
      expect((err as ClarusError).message).toMatch(/\+layout\.tscl:2:1 @layout in a folder layout: a \+layout\.tscl can't choose its own layouts yet/)
    }
  }
  // A page's @layout none still works.
  expect(() => compile(source, { file: 'src/pages/docs/a.tscl', target: 'server', scope: 's' })).not.toThrow()
})

test("#850·5: a page's own <cl-head> is marked data-cl-page (its tags then win over the layouts'); a component's isn't", async () => {
  const LAYOUT = '<div><slot /><cl-head><title>Layout</title></cl-head></div>\n'
  const deps = { './l.tscl': compile(LAYOUT, { file: 'l.tscl', target: 'server', scope: 's' }).code }
  const page = await importCode(compile('<cl-head><title>Page</title></cl-head><h1>x</h1>\n', { ...opts, layouts: ['./l.tscl'] }).code, 'page-head', deps)
  expect(unscoped(await page.render({}, undefined, { route: { path: '/', params: {} } }))).toBe('<div><cl-head data-cl-page><title>Page</title></cl-head><h1>x</h1><cl-head><title>Layout</title></cl-head></div>')
  // A page with no layouts is still a page (the plugin passes []).
  const bare = await importCode(compile('<cl-head><title>Page</title></cl-head><h1>x</h1>\n', { ...opts, layouts: [] }).code, 'page-bare')
  expect(unscoped(await bare.render({}))).toContain('<cl-head data-cl-page>')
  const component = await importCode(compile(LAYOUT, { file: 'c.tscl', target: 'server', scope: 's' }).code, 'comp-head')
  expect(unscoped(await component.render({}))).not.toContain('data-cl-page')
})

// #850·1: each top-level fill goes to the innermost layout that has its slot; before, all went to the innermost, so a
// fill for an outer layout's slot failed the render.
test('#850: a page fills its outer layout\'s named slot and its inner one\'s; the default content stays innermost', async () => {
  const shell = '<div class="shell"><aside><slot name="sidebar" /></aside><slot /></div>\n'
  const section = '<section><nav><slot name="crumbs" /></nav><slot /></section>\n'
  const o = { file: 'src/pages/docs/index.tscl', target: 'server' as const, scope: 's', layouts: ['/src/pages/+layout.tscl', '/src/pages/docs/+layout.tscl'], layoutSlots: [['sidebar'], ['crumbs']] }
  const page = "@slot('sidebar') {<p>side</p>}\n@slot('crumbs') {<p>crumbs</p>}\n<h1>Docs</h1>\n"
  const { render } = await importCode(compile(page, o).code, 'layout-slots', {
    '/src/pages/+layout.tscl': compile(shell, { file: 'src/pages/+layout.tscl', target: 'server', scope: 's' }).code,
    '/src/pages/docs/+layout.tscl': compile(section, { file: 'src/pages/docs/+layout.tscl', target: 'server', scope: 's' }).code,
  })
  expect(unscoped(await render({}))).toBe('<div class="shell"><aside><p>side</p></aside><section><nav><p>crumbs</p></nav><h1>Docs</h1></section></div>')
  // A name both have goes to the inner one.
  const both = compile("@slot('crumbs') {x}\n<h1>Docs</h1>\n", { ...o, layoutSlots: [['crumbs'], ['crumbs']] }).code
  expect(both.indexOf('"crumbs"')).toBeGreaterThan(both.indexOf('__cl_render___cl_layout_1('))
  // A name none has: located, each layout's slots, the closest name.
  expect(() => compile("<h1>Docs</h1>\n@slot('sidbar') {x}\n", o)).toThrow('src/pages/docs/index.tscl:2:1 no layout of this page has a slot "sidbar": did you mean "sidebar"? (src/pages/+layout.tscl: sidebar; src/pages/docs/+layout.tscl: crumbs)')
  expect(() => compile("@slot('x') {x}\n<h1>Docs</h1>\n", { ...o, layoutSlots: [[], []] })).toThrow('src/pages/docs/index.tscl:1:1 no layout of this page has a slot "x": (src/pages/+layout.tscl: no named slots; src/pages/docs/+layout.tscl: no named slots)')
})

// #850 P2: a folder layout's own top-level @slot('x') fills go to the innermost layout around it with a slot x, by the
// same rule as a page's; before, they failed the build ("@slot only works directly inside a component tag").
test("#850: a folder layout fills its parent layout's slot; the page fills the section's; a page's own fill wins", async () => {
  const shell = '<div class="shell"><aside><slot name="sidebar" /></aside><slot /></div>\n'
  const section = "@input path: string = ''\n@slot('sidebar') {<a href=\"/docs\">{{ path }} menu</a>}\n<section><nav><slot name=\"crumbs\" /></nav><slot /></section>\n"
  const around = { parentLayouts: ['/src/pages/+layout.tscl'], layoutSlots: [['sidebar']] }
  const deps = {
    '/src/pages/+layout.tscl': compile(shell, { file: 'src/pages/+layout.tscl', target: 'server', scope: 's', parentLayouts: [], layoutSlots: [] }).code,
    '/src/pages/docs/+layout.tscl': compile(section, { file: 'src/pages/docs/+layout.tscl', target: 'server', scope: 's', ...around }).code,
  }
  const o = { file: 'src/pages/docs/index.tscl', target: 'server' as const, scope: 's', layouts: ['/src/pages/+layout.tscl', '/src/pages/docs/+layout.tscl'], layoutSlots: [['sidebar'], ['crumbs']], layoutFills: [false, true] }
  const route = { route: { path: '/docs/intro', params: {} } }
  const { render } = await importCode(compile("@slot('crumbs') {<p>crumbs</p>}\n<h1>Docs</h1>\n", o).code, 'layout-fills', deps)
  expect(unscoped(await render({}, undefined, route))).toBe('<div class="shell"><aside><a href="/docs">/docs/intro menu</a></aside><section><nav><p>crumbs</p></nav><h1>Docs</h1></section></div>')
  const own = await importCode(compile("@slot('sidebar') {<p>mine</p>}\n<h1>Docs</h1>\n", o).code, 'layout-fills-own', deps)
  expect(unscoped(await own.render({}, undefined, route))).toBe('<div class="shell"><aside><p>mine</p></aside><section><nav></nav><h1>Docs</h1></section></div>')
  // An island page's layouts get them too.
  const island = await importCode(compile('<script>\n  let n = state(0)\n</script>\n<button type="button" (click)="n++">{{ n }}</button>\n', { ...o, clientUrl: '/p.js' }).code, 'layout-fills-island', deps)
  expect(unscoped(await island.render({}, undefined, route))).toContain('<aside><a href="/docs">/docs/intro menu</a></aside>')
  // A name no layout around it has: located in the layout, with the closest name.
  expect(() => compile("<section><slot /></section>\n@slot('sidbar') {x}\n", { file: 'src/pages/docs/+layout.tscl', target: 'server', ...around })).toThrow('src/pages/docs/+layout.tscl:2:1 no layout around this layout has a slot "sidbar": did you mean "sidebar"? (src/pages/+layout.tscl: sidebar)')
  expect(() => compile("<div><slot /></div>\n@slot('sidebar') {x}\n", { file: 'src/pages/+layout.tscl', target: 'server', parentLayouts: [], layoutSlots: [] })).toThrow('src/pages/+layout.tscl:2:1 no layout around this layout has a slot "sidebar": (no layouts are around it)')
  expect(() => compile("<div><slot /></div>\n@slot('default') {x}\n", { file: 'src/pages/docs/+layout.tscl', target: 'server', ...around })).toThrow("src/pages/docs/+layout.tscl:2:1 @slot('default') in a folder layout fills nothing: its own template is what goes around the page")
  expect(() => compile("<script>\n  let n = state(0)\n</script>\n<div (click)=\"n++\"><slot /></div>\n@slot('sidebar') {x}\n", { file: 'src/pages/docs/+layout.tscl', target: 'server', clientUrl: '/l.js', ...around })).toThrow("src/pages/docs/+layout.tscl:5:1 this island layout can't fill its parent layouts' slots")
  // Without the layouts around it (its stylesheet, its browser module): the fills are left out, no error.
  expect(compile(section, { file: 'src/pages/docs/+layout.tscl', target: 'client' }).code).toBe('export {}\n')
})

// #1741 review: a parent fill that only forwards a slot nobody fills leaves the parent layout's fallback showing.
test("#850: a folder layout's parent fill that only forwards an empty slot keeps the parent's fallback", async () => {
  const shell = '<div class="shell"><aside><slot name="sidebar"><i>default</i></slot></aside><slot /></div>\n'
  const section = "@slot('sidebar') {<slot name=\"side\" />}\n<section><slot /></section>\n"
  const deps = {
    '/src/pages/+layout.tscl': compile(shell, { file: 'src/pages/+layout.tscl', target: 'server', scope: 's', parentLayouts: [], layoutSlots: [] }).code,
    '/src/pages/docs/+layout.tscl': compile(section, { file: 'src/pages/docs/+layout.tscl', target: 'server', scope: 's', parentLayouts: ['/src/pages/+layout.tscl'], layoutSlots: [['sidebar']] }).code,
  }
  const o = { file: 'src/pages/docs/index.tscl', target: 'server' as const, scope: 's', layouts: ['/src/pages/+layout.tscl', '/src/pages/docs/+layout.tscl'], layoutSlots: [['sidebar'], []], layoutFills: [false, true] }
  const { render } = await importCode(compile('<h1>Docs</h1>\n', o).code, 'layout-fills-forward', deps)
  expect(unscoped(await render({}, undefined, { route: { path: '/docs', params: {} } }))).toBe('<div class="shell"><aside><i>default</i></aside><section><h1>Docs</h1></section></div>')
})

// #850 P2: a folder layout's parent fills go through the template passes its own markup does.
test('#850: a folder layout\'s parent fill gets automatic components, unwrapped <fragment>s, folded [class.x] and its scope', async () => {
  const section = "@slot('sidebar') {<fragment><site-menu /><a class=\"link\" [class.on]=\"true\">x</a></fragment>}\n<section><slot /></section>\n<style scoped>\na { color: red }\n</style>\n"
  const code = compile(section, { file: 'src/pages/docs/+layout.tscl', target: 'server', scope: 's', parentLayouts: ['/src/pages/+layout.tscl'], layoutSlots: [['sidebar']], components: { 'site-menu': '/src/components/site-menu.tscl' } }).code
  const { fills } = await importCode(code, 'layout-fills-passes', { '/src/components/site-menu.tscl': compile('<nav>menu</nav>\n', { file: 'src/components/site-menu.tscl', target: 'server', scope: 'm' }).code })
  const html = fills({})['/src/pages/+layout.tscl'].sidebar()
  expect(html).toBe('<nav class="cl-c-m">menu</nav><a class="link on cl-c-s">x</a>')
})

test("#850: a folder layout's parent fill reads the context the layouts around it provide", async () => {
  const shell = "<script server>\n  provide('theme', 'dark')\n</script>\n<div><aside><slot name=\"sidebar\" /></aside><slot /></div>\n"
  const section = "@context theme: string\n@context tone: string = 'none'\n@slot('sidebar') {<p>{{ theme }} {{ tone }}</p>}\n<section>{{ theme }}<slot /></section>\n"
  const deps = {
    '/src/pages/+layout.tscl': compile(shell, { file: 'src/pages/+layout.tscl', target: 'server', scope: 's', parentLayouts: [], layoutSlots: [] }).code,
    '/src/pages/docs/+layout.tscl': compile(section, { file: 'src/pages/docs/+layout.tscl', target: 'server', scope: 's', parentLayouts: ['/src/pages/+layout.tscl'], layoutSlots: [['sidebar']] }).code,
  }
  const o = { file: 'src/pages/docs/index.tscl', target: 'server' as const, scope: 's', layouts: ['/src/pages/+layout.tscl', '/src/pages/docs/+layout.tscl'], layoutSlots: [['sidebar'], []], layoutFills: [false, true] }
  const { render } = await importCode(compile('<h1>Docs</h1>\n', o).code, 'layout-fills-context', deps)
  expect(unscoped(await render({}, undefined, { route: { path: '/docs', params: {} } }))).toBe('<div><aside><p>dark none</p></aside><section>dark<h1>Docs</h1></section></div>')
})

// #1741 review: a parent places each slot under its own providers; each fill reads the context where it renders.
test("#850: a folder layout's parent fills each read the context of the place they render", async () => {
  const prov = "@input v: string\n<script server>\n  provide('theme', v)\n</script>\n<div><slot /></div>\n"
  const shell = "@import prov from '/src/prov.tscl'\n<main><prov v=\"A\"><slot name=\"left\" /></prov><prov v=\"B\"><slot name=\"right\" /></prov><slot /></main>\n"
  const section = "@context theme: string = 'none'\n@slot('left') {<i>{{ theme }}</i>}\n@slot('right') {<b>{{ theme }}</b>}\n<section><slot /></section>\n"
  const deps = {
    '/src/prov.tscl': compile(prov, { file: 'src/prov.tscl', target: 'server', scope: 's' }).code,
    '/src/pages/+layout.tscl': compile(shell, { file: 'src/pages/+layout.tscl', target: 'server', scope: 's', parentLayouts: [], layoutSlots: [] }).code,
    '/src/pages/docs/+layout.tscl': compile(section, { file: 'src/pages/docs/+layout.tscl', target: 'server', scope: 's', parentLayouts: ['/src/pages/+layout.tscl'], layoutSlots: [['left', 'right']] }).code,
  }
  const o = { file: 'src/pages/docs/index.tscl', target: 'server' as const, scope: 's', layouts: ['/src/pages/+layout.tscl', '/src/pages/docs/+layout.tscl'], layoutSlots: [['left', 'right'], []], layoutFills: [false, true] }
  const { render } = await importCode(compile('<h1>Docs</h1>\n', o).code, 'layout-fills-two-contexts', deps)
  const html = unscoped(await render({}, undefined, { route: { path: '/docs', params: {} } }))
  expect(html).toContain('<i>A</i>')
  expect(html).toContain('<b>B</b>')
})

test("#850: a folder layout that fills its parent layouts' slots can't have a <script server> (its fills and its markup would each run it)", () => {
  const around = { file: 'src/pages/docs/+layout.tscl', target: 'server' as const, parentLayouts: ['/src/pages/+layout.tscl'], layoutSlots: [['sidebar']] }
  for (const script of ['<script server>\n  const at = Date.now()\n</script>\n', '<script server>\n  const at = await Promise.resolve(1)\n</script>\n']) {
    expect(() => compile(`${script}@slot('sidebar') {<p>{{ at }}</p>}\n<section>{{ at }}<slot /></section>\n`, around)).toThrow("src/pages/docs/+layout.tscl:1:1 this folder layout fills its parent layouts' slots, so it can't have a <script server>")
  }
  // Without fills it may
  expect(() => compile('<script server>\n  const at = Date.now()\n</script>\n<section>{{ at }}<slot /></section>\n', around)).not.toThrow()
})

test('#1886 review: an island page with defAttrs() inside its layouts takes its route data by the usual names only, as without layouts', async () => {
  const page = '<script>\n  const attrs = defAttrs()\n  let n = state(0)\n</script>\n<button [...]="attrs" (click)="n++">{{ n }}</button>\n'
  const { render } = await load(page)
  const html = unscoped(await render({ slug: 'route-field', 'data-x': '1' }, undefined, { route: { path: '/admin/users', params: {} } }))
  expect(html).not.toContain('route-field')
  expect(html).toContain('data-x="1"')
})

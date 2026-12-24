// @vitest-environment happy-dom
// #9: dynamic attributes — [attr]="expr" bindings and {{ }} inside attribute values.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { importCode } from '../helpers.ts'

async function render(source: string, props = {}) {
  const { render } = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'attrs')
  return render(props) as string
}
function compileError(source: string): ClarusError {
  try { compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }) } catch (e) { return e as ClarusError }
  throw new Error('expected compile to throw')
}
async function mount(source: string, props = {}) {
  const server = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'attrs-s')
  const client = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, 'attrs-c')
  document.body.innerHTML = server.render(props)
  const island = document.querySelector('cl-island')!
  client.attach(island, props)
  return island
}

test('[attr] binds an expression', async () => {
  expect(await render('@input url: string\n<a [href]="url">x</a>', { url: '/guide/islands' })).toBe('<a href="/guide/islands">x</a>')
})

test('bound values are escaped for the attribute', async () => {
  expect(await render('@input t: string\n<b [title]="t">x</b>', { t: `"><script>alert('x')</script>` }))
    .toBe('<b title="&quot;&gt;&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;">x</b>')
})

test('javascript: and vbscript: URLs are refused in URL attributes only', async () => {
  const src = '@input u: string\n<div>\n<a [href]="u" [title]="u">x</a><img [src]="u">\n</div>'
  for (const u of ['javascript:alert(1)', '  JaVaScRiPt:alert(1)', 'vbscript:msgbox(1)']) {
    const out = await render(src, { u })
    expect(out).toContain('href="about:invalid#unsafe"')
    expect(out).toContain('src="about:invalid#unsafe"')
    expect(out).toContain(`title="${u.replace(/'/g, '&#39;')}"`)
  }
  expect(await render(src, { u: 'https://example.com/?a=1&b=2' })).toContain('href="https://example.com/?a=1&amp;b=2"')
})

test('true adds a boolean attribute; false, null and undefined remove it', async () => {
  const src = '@input on: unknown\n<button [disabled]="on">x</button>'
  expect(await render(src, { on: true })).toBe('<button disabled>x</button>')
  for (const on of [false, null, undefined]) expect(await render(src, { on })).toBe('<button>x</button>')
})

test('{{ }} inside an attribute value interpolates to a string', async () => {
  const src = `@input slug: string\n@input active: boolean\n<a href="/guide/{{ slug }}" class="nav {{ active ? 'on' : '' }}">x</a>`
  expect(await render(src, { slug: 'a b&c', active: true })).toBe('<a href="/guide/a b&amp;c" class="nav on">x</a>')
  expect(await render(src, { slug: null, active: false })).toBe('<a href="/guide/" class="nav">x</a>')
})

test('an interpolated URL attribute is checked as a whole', async () => {
  expect(await render('@input u: string\n<a href="{{ u }}">x</a>', { u: 'javascript:alert(1)' })).toBe('<a href="about:invalid#unsafe">x</a>')
})

test('on* attributes are a located build error', () => {
  expect(compileError('@input f: string\n<b [onclick]="f">x</b>').message).toMatch(/^x\.tscl:2:4 .*use \(click\)/)
  expect(compileError('@input f: string\n<b onclick="{{ f }}">x</b>').message).toMatch(/^x\.tscl:2:4 .*use \(click\)/)
})

test('non-reactive attributes in a stateful component get no marker', async () => {
  // A constant never changes. (Inputs of an island are reactive since #217: an attribute reading one has a marker.)
  const out = await render(`<script>let n = state(0)</script>\n<a [href]="'/' + 'a'" (click)="n++">{{ n }}</a>`)
  expect(out).not.toContain('data-cl-a')
  expect(out).toContain('href="/a"')
})

test('attributes that read state update in the browser', async () => {
  const island = await mount(`<script>
  let n = state(0)
  let url = state('/a')
</script>
<a [href]="url" title="clicked {{ n }} times" [data-even]="n % 2 === 0" (click)="n++; url = '/b'">go</a>`)
  const a = island.querySelector('a')!
  expect(a.getAttribute('href')).toBe('/a')
  expect(a.getAttribute('title')).toBe('clicked 0 times')
  expect(a.hasAttribute('data-even')).toBe(true)
  a.click()
  expect(a.getAttribute('href')).toBe('/b')
  expect(a.getAttribute('title')).toBe('clicked 1 times')
  expect(a.hasAttribute('data-even')).toBe(false)
})

test('a reactive URL attribute is still checked in the browser', async () => {
  const island = await mount(`<script>let u = state('/ok')</script>\n<a [href]="u" (click)="u = 'javascript:alert(1)'">go</a>`)
  const a = island.querySelector('a')!
  a.click()
  expect(a.getAttribute('href')).toBe('about:invalid#unsafe')
})

test('URL attributes allow only safe schemes (allowlist)', async () => {
  const src = '@input u: string\n<a [href]="u">x</a>'
  for (const ok of ['/guide/x', '../x', '#top', '?q=1', 'https://example.com', 'http://example.com', 'mailto:a@b.c', 'tel:+123']) {
    expect(await render(src, { u: ok }), ok).toContain(`href="${ok}"`)
  }
  for (const bad of ['data:text/html,<script>alert(1)</script>', 'ftp://x', 'file:///etc/passwd', 'blob:https://x/y', 'jav\tascript:alert(1)']) {
    expect(await render(src, { u: bad }), bad).toContain('href="about:invalid#unsafe"')
  }
})

test('raster data: images are allowed for image attributes only', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgo='
  expect(await render('@input u: string\n<img [src]="u">', { u: png })).toContain(`src="${png}"`)
  expect(await render('@input u: string\n<img [src]="u">', { u: 'data:image/svg+xml,<svg onload=alert(1)>' })).toContain('src="about:invalid#unsafe"')
  expect(await render('@input u: string\n<a [href]="u">x</a>', { u: png })).toContain('href="about:invalid#unsafe"')
})

test('object URLs (blob:) are allowed for image attributes, a preview of a picked file; never for href', async () => {
  const blob = 'blob:https://example.com/0f7a1c2e-5b9d-4c1a-9e2f-3a4b5c6d7e8f'
  expect(await render('@input u: string\n<img [src]="u">', { u: blob })).toContain(`src="${blob}"`)
  expect(await render('@input u: string\n<video [poster]="u"></video>', { u: blob })).toContain(`poster="${blob}"`)
  expect(await render('@input u: string\n<a [href]="u">x</a>', { u: blob })).toContain('href="about:invalid#unsafe"')
})

test('more URL-bearing attributes are checked', async () => {
  for (const name of ['data', 'codebase', 'ping', 'manifest', 'longdesc']) {
    expect(await render(`@input u: string\n<x-el [${name}]="u"></x-el>`, { u: 'javascript:alert(1)' }), name).toContain(`${name}="about:invalid#unsafe"`)
  }
})

test('SVG animation attributes are URL-checked on animation elements only', async () => {
  for (const tag of ['animate', 'set', 'animateMotion', 'animateTransform']) {
    for (const name of ['to', 'from', 'values', 'by']) {
      expect(await render(`@input u: string\n<${tag} [${name}]="u" />`, { u: 'javascript:alert(1)' }), `${tag} ${name}`).toContain(`${name}="about:invalid#unsafe"`)
    }
  }
  // Elsewhere they are ordinary data, even when they look like a scheme.
  const out = await render(`<x-slider [values]="'ready;status:active'" [from]="'status:active'" [to]="10" [by]="2"></x-slider>`)
  expect(out).toBe('<x-slider values="ready;status:active" from="status:active" to="10" by="2"></x-slider>')
})

test('srcset checks every candidate', async () => {
  const src = '@input s: string\n<img [srcset]="s">'
  expect(await render(src, { s: '/a.png 1x, /b.png 2x' })).toContain('srcset="/a.png 1x, /b.png 2x"')
  expect(await render(src, { s: '/a.png 1x, javascript:alert(1) 2x' })).toContain('srcset="about:invalid#unsafe"')
})

test('#248: a URL that loads a page or resource into this one can\'t come from data: a located build error', () => {
  // § marks the attribute the error points at.
  for (const marked of ['<iframe §[src]="u"></iframe>', '<iframe §src="{{ u }}"></iframe>', '<frame §[src]="u"></frame>', '<embed §[src]="u">', '<object §[data]="u"></object>', '<object §codebase="{{ u }}"></object>', '<base §[href]="u">', '<link rel="stylesheet" §[href]="u">', '<link §[href]="u">', '<link [rel]="u" §[href]="u">', '<link rel="canonical icon" §[href]="u">', '<link rel="canonical" [rel]="u" §[href]="u">', '<link rel="canonical" rel="stylesheet" §[href]="u">', '<link [rel]="u" rel="canonical" §[href]="u">']) {
    const tag = marked.replace('§', '')
    expect(compileError(`@input u: string\n${tag}`).message, tag).toMatch(new RegExp(`^x\\.tscl:2:${marked.indexOf('§') + 1} .*static`))
  }
})

test('#248: iframe sandbox, allow and referrerpolicy are static only, so data can\'t loosen an iframe', () => {
  for (const attr of ['[sandbox]="u"', 'allow="{{ u }}"', '[referrerpolicy]="u"']) {
    expect(compileError(`@input u: string\n<iframe src="/a" ${attr}></iframe>`).message, attr).toMatch(/^x\.tscl:2:18 .*static/)
  }
})

test('#248: still allowed: static resource URLs, links and images from data, and <link> rels that load nothing', async () => {
  const html = await render('@input u: string = "https://example.com/p"\n<div><iframe src="/embed" sandbox="allow-scripts"></iframe><a [href]="u">a</a><img [src]="u"><link rel="canonical" [href]="u"><link rel="alternate prev" href="{{ u }}"></div>')
  expect(html).toBe('<div><iframe src="/embed" sandbox="allow-scripts"></iframe><a href="https://example.com/p">a</a><img src="https://example.com/p"><link rel="canonical" href="https://example.com/p"><link rel="alternate prev" href="https://example.com/p"></div>')
})

test('binding srcdoc is a located build error', () => {
  expect(compileError('@input h: string\n<iframe [srcdoc]="h"></iframe>').message).toMatch(/^x\.tscl:2:9 .*srcdoc/)
  expect(compileError('@input h: string\n<iframe srcdoc="{{ h }}"></iframe>').message).toMatch(/^x\.tscl:2:9 .*srcdoc/)
})

test('list-valued URL attributes check every entry (values by ";", ping by whitespace)', async () => {
  expect(await render('@input v: string\n<animate [values]="v" />', { v: '/a;/b' })).toContain('values="/a;/b"')
  expect(await render('@input v: string\n<animate [values]="v" />', { v: '/ok;javascript:alert(1)' })).toContain('values="about:invalid#unsafe"')
  expect(await render('@input p: string\n<a [ping]="p">x</a>', { p: '/track https://x.example/t' })).toContain('ping="/track https://x.example/t"')
  expect(await render('@input p: string\n<a [ping]="p">x</a>', { p: '/track javascript:alert(1)' })).toContain('ping="about:invalid#unsafe"')
})

test('in the browser, SVG animation attributes are also checked only on animation elements', async () => {
  const island = await mount(`<script>
  let v = state('ready;status:active')
  let u = state('/ok')
</script>
<div>
<x-slider [values]="v"></x-slider><animate [values]="u" /><b (click)="v = 'next;status:done'; u = '/ok;javascript:alert(1)'">go</b>
</div>`)
  ;(island.querySelector('b') as HTMLElement).click()
  expect(island.querySelector('x-slider')!.getAttribute('values')).toBe('next;status:done')
  expect(island.querySelector('animate')!.getAttribute('values')).toBe('about:invalid#unsafe')
})

test('#800: an iframe src may take values after a static same-origin path, each one URL-encoded', async () => {
  const src = '@input slug: string\n@input mode: string = "draft"\n<iframe title="Preview" src="/stores/{{ slug }}?preview={{ mode }}"></iframe>'
  expect(await render(src, { slug: 'acme' })).toBe('<iframe title="Preview" src="/stores/acme?preview=draft"></iframe>')
  // A value can't leave the path: no other origin (//host), no other segment, no scheme
  expect(await render('@input s: string\n<iframe src="/p/{{ s }}"></iframe>', { s: '/evil.example/x' })).toBe('<iframe src="/p/%2Fevil.example%2Fx"></iframe>')
  expect(await render(src, { slug: '../admin', mode: 'x&y=1' })).toBe('<iframe title="Preview" src="/stores/..%2Fadmin?preview=x%26y%3D1"></iframe>')
  // <frame> alike
  expect(await render('@input s: string\n<frame src="/f/{{ s }}"></frame>', { s: 'a b' })).toBe('<frame src="/f/a%20b"></frame>')
})

test('#800: in an island, the frame follows its values, encoded the same way', async () => {
  const island = await mount('<script>\n  let slug = state("a")\n</script>\n<div>\n<iframe title="P" src="/stores/{{ slug }}"></iframe><button (click)="slug = \'b/c\'">go</button>\n</div>')
  expect(island.querySelector('iframe')!.getAttribute('src')).toBe('/stores/a')
  island.querySelector('button')!.click()
  expect(island.querySelector('iframe')!.getAttribute('src')).toBe('/stores/b%2Fc')
})

test('#800: still static only: [src], a value first, another origin or scheme, and \\ after the first /', () => {
  for (const marked of ['<iframe §[src]="\'/stores/\' + u"></iframe>', '<iframe §src="{{ u }}/x"></iframe>', '<iframe §src="//{{ u }}"></iframe>', '<iframe §src="/\\{{ u }}"></iframe>', '<iframe §src="https://x.example/{{ u }}"></iframe>', '<iframe §src="stores/{{ u }}"></iframe>',
    // a value right after the first /: an empty one would leave //… (another site) with what follows
    '<iframe §src="/{{ u }}"></iframe>', '<iframe §src="/{{ u }}/{{ u }}"></iframe>',
    // what the browser strips or decodes there: a tab, a line break, an entity (/&#9;/ is //)
    '<iframe §src="/\t/{{ u }}"></iframe>', '<iframe §src="/\n/{{ u }}"></iframe>', '<iframe §src="/\r/{{ u }}"></iframe>', '<iframe §src="/&#9;/{{ u }}"></iframe>', '<iframe §src="/&#47;{{ u }}"></iframe>']) {
    const tag = marked.replace('§', '')
    const message = compileError(`@input u: string\n${tag}`).message
    expect(message, tag).toMatch(new RegExp(`^x\\.tscl:2:${marked.indexOf('§') + 1} .*static`))
    // and the error names the form that works
    expect(message, tag).toContain('src="/path/{{ value }}"')
  }
  // Only src: sandbox, allow and referrerpolicy stay static, even written as a path with a value after it
  for (const attr of ['sandbox', 'allow', 'referrerpolicy']) {
    expect(compileError(`@input u: string\n<iframe src="/a" ${attr}="/{{ u }}"></iframe>`).message, attr).toMatch(/^x\.tscl:2:18 .*static/)
  }
})

test('#800: attaching an island leaves an attribute the server already wrote as it is (an iframe would reload)', async () => {
  const sets: string[] = []
  const original = Element.prototype.setAttribute
  Element.prototype.setAttribute = function (name: string, value: string) { sets.push(name); return original.call(this, name, value) }
  try {
    await mount('<script>let page = "holes"</script>\n<div>\n<iframe src="/guide/{{ page }}" (load)="page = page"></iframe><img [alt]="page">\n</div>')
  } finally {
    Element.prototype.setAttribute = original
  }
  expect(sets).toEqual([])
})

test('#800 review: a reactive spread leaves unchanged attributes alone too; a form control named getAttribute is fine', async () => {
  const sets: string[] = []
  const original = Element.prototype.setAttribute
  Element.prototype.setAttribute = function (name: string, value: string) { sets.push(name); return original.call(this, name, value) }
  try {
    await mount('<script>let src = state("/a.png")</script>\n<div>\n<img [...]="{ src, alt: \'a\' }" (load)="src = src"><form [title]="src"><input name="getAttribute"></form>\n</div>')
  } finally {
    Element.prototype.setAttribute = original
  }
  expect(sets.filter((n) => n !== 'class')).toEqual([]) // class: merged with the scope class, elsewhere
})

test('#1023: a preload\'s relative href is imported with ?url; one from data is still refused', () => {
  const server = compile('<link rel="preload" as="font" href="./a.woff2"><link rel="preload" as="font" href="/b.woff2">', { file: 'x.tscl', target: 'server' }).code
  expect(server).toMatch(/import __cl_asset0 from '\.\/a\.woff2\?cl-preload'/)
  expect(server).toContain('href=\\"/b.woff2\\"') // as written: an absolute href is a public/ file
  expect(() => compile('<script lang="ts">\n  const { font } = defProps<{ font: string }>()\n</script>\n<link rel="preload" as="font" [href]="font">', { file: 'x.tscl', target: 'server' })).toThrow(/href on <link> can load a stylesheet, icon or script/)
  expect(() => compile('<link rel="preload" as="font" [href]="__cl_asset0">', { file: 'x.tscl', target: 'server' })).toThrow(/href on <link>/)
})

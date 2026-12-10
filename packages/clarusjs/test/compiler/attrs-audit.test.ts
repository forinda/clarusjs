// @vitest-environment happy-dom
// #241: property vs attribute, checked against vue-core's exceptions (runtime-dom patchProp shouldSetAsProp,
// value set last, vModel details). clarusjs always sets attributes (plus the value/checked properties of fields), so
// most of Vue's exceptions can't happen here; these tests pin that, and the cases that needed a fix.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'
import { attrValue } from '../../src/runtime/attrs.ts'

async function mount(source: string) {
  const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'audit-s')
  const c = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, 'audit-c')
  document.body.innerHTML = s.render({})
  const island = document.querySelector('cl-island')!
  c.attach(island, {})
  return { island, html: s.render({}) as string, $: <E extends Element = HTMLInputElement>(sel: string) => island.querySelector(sel) as unknown as E }
}
const fire = (el: Element, type: string, init: EventInit & { isComposing?: boolean } = {}) => {
  const e = new Event(type, { bubbles: true, ...init })
  if (init.isComposing) Object.defineProperty(e, 'isComposing', { value: true })
  el.dispatchEvent(e)
}

test('always attributes: form, list, textarea type, width/height, svg (case kept)', async () => {
  const { $, html } = await mount(`<script>
  let f = state('f1'); let w = state(10)
</script>
<div><input class="a" [form]="f" [list]="'opts'"><textarea [type]="'x'"></textarea><img [width]="w" [height]="w" alt="">
<svg [viewBox]="'0 0 ' + w + ' ' + w"><circle [r]="w" /></svg></div>`)
  expect($('input.a').getAttribute('form')).toBe('f1')
  expect($('input.a').getAttribute('list')).toBe('opts')
  expect($('textarea').getAttribute('type')).toBe('x')
  expect($('img').getAttribute('width')).toBe('10')
  expect(html).toContain('viewBox="0 0 10 10"')
  expect($('circle').getAttribute('r')).toBe('10')
})

test('enumerated attributes and ARIA states keep false as "false"; aria-current false still removes it', async () => {
  const { $, html } = await mount(`<script>
  let on = state(false)
</script>
<div><p class="p" [spellcheck]="on" [draggable]="on" [contenteditable]="on" [translate]="on" [aria-expanded]="on" [aria-current]="on && 'page'" [hidden]="on">x</p>
<button (click)="on = !on">t</button></div>`)
  expect(html).toContain('spellcheck="false" draggable="false" contenteditable="false" translate="no" aria-expanded="false"')
  expect($('p').hasAttribute('hidden')).toBe(false) // a boolean attribute: false removes it
  expect($('p').hasAttribute('aria-current')).toBe(false) // the `active ? 'page' : false` idiom
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  const p = $('p')
  expect([p.getAttribute('spellcheck'), p.getAttribute('draggable'), p.getAttribute('contenteditable'), p.getAttribute('translate'), p.getAttribute('aria-expanded')]).toEqual(['true', 'true', 'true', 'yes', 'true'])
  expect(p.getAttribute('hidden')).toBe('')
})

test('value is set after type, min, max and step, whatever their order in the tag (a browser clamps it otherwise)', () => {
  const code = compile('<script>\n  let v = state(150); let max = state(200)\n</script>\n<div><input type="range" [value]="v" [max]="max"></div>', { file: 'x.tscl', target: 'client' }).code
  expect(code.indexOf('"max"')).toBeGreaterThan(-1)
  expect(code.indexOf('"max"')).toBeLessThan(code.indexOf('"value"'))
})

test('<option [value]>, and a null value is an empty field', async () => {
  const { $ } = await mount(`<script>
  let opt = state('b'); let v = state(null)
</script>
<div><select [(value)]="opt"><option [value]="'a'">A</option><option [value]="'b'">B</option></select><input class="n" [value]="v"></div>`)
  expect($<HTMLSelectElement>('select').value).toBe('b')
  expect($('input.n').value).toBe('')
})

test('[(value)] on a text field doesn\'t write mid-composition (IME); it writes when composition ends', async () => {
  const { $ } = await mount(`<script>
  let t = state('')
</script>
<div><input [(value)]="t"><p class="out">{{ t }}</p></div>`)
  const input = $('input')
  input.value = 'ｋ'
  fire(input, 'input', { isComposing: true })
  expect($('p.out').textContent).toBe('')
  input.value = 'か'
  fire(input, 'compositionend')
  expect($('p.out').textContent).toBe('か')
})

test('[(value)] on number and range inputs writes numbers (an empty field stays "")', async () => {
  const { $ } = await mount(`<script>
  let n = state(1)
</script>
<div><input type="number" [(value)]="n"><p class="out">{{ typeof n }} {{ n }}</p></div>`)
  const input = $('input')
  input.value = '42'
  fire(input, 'input')
  expect($('p.out').textContent).toBe('number 42')
  input.value = ''
  fire(input, 'input')
  expect($('p.out').textContent).toBe('string ')
})

test('[(value)] on checkboxes with a value binds an array: checked when it includes the value; toggling adds or removes', async () => {
  const { $ } = await mount(`<script>
  let tags = state(['a'])
</script>
<div><input class="a" type="checkbox" value="a" [(value)]="tags"><input class="b" type="checkbox" value="b" [(value)]="tags"><p class="out">{{ tags.join(',') }}</p></div>`)
  expect($('input.a').checked).toBe(true)
  expect($('input.b').checked).toBe(false)
  $('input.b').click()
  expect($('p.out').textContent).toBe('a,b')
  $('input.a').click()
  expect($('p.out').textContent).toBe('b')
})

test('[(value)] on <select multiple> binds an array of the selected values', async () => {
  const { $ } = await mount(`<script>
  let picked = state(['b'])
</script>
<div><select multiple [(value)]="picked"><option value="a">A</option><option value="b">B</option><option value="c">C</option></select><p class="out">{{ picked.join(',') }}</p></div>`)
  const select = $<HTMLSelectElement>('select')
  expect([...select.options].map((o) => o.selected)).toEqual([false, true, false])
  select.options[2]!.selected = true
  fire(select, 'change')
  expect($('p.out').textContent).toBe('b,c')
})

test('#831: true on any aria-* attribute writes "true" (an empty value is ARIA\'s default), on the server and in the browser', async () => {
  const { $, html } = await mount(`<script>
  let open = state(false)
</script>
<div><p class="p" [aria-hidden]="!open" [aria-modal]="open" [aria-invalid]="open" [aria-current]="open">x</p>
<button (click)="open = !open">t</button></div>`)
  expect(html).toContain('aria-hidden="true"')
  expect($('p').hasAttribute('aria-modal')).toBe(false) // false still removes it: absent and "false" mean the same
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  const p = $('p')
  expect(p.hasAttribute('aria-hidden')).toBe(false)
  expect([p.getAttribute('aria-modal'), p.getAttribute('aria-invalid'), p.getAttribute('aria-current')]).toEqual(['true', 'true', 'true'])
})

test('#831: a spread or passed aria-* attribute set to true is "true" too', async () => {
  const { attrValue } = await import('../../src/runtime/attrs.ts')
  expect(attrValue('aria-busy', true)).toBe('true')
  expect(attrValue('ARIA-Hidden', true)).toBe('true')
  expect(attrValue('aria-busy', false)).toBe(null)
  expect(attrValue('disabled', true)).toBe(true)
})

test('#831: a falsy value on a boolean attribute removes it (0, NaN), except "" (as written); hidden="until-found" stays', async () => {
  const { $, html } = await mount(`<script>
  let n = state(0); let h = state('until-found')
</script>
<div><button class="b" [disabled]="n" [hidden]="n">x</button><details [open]="n"></details><p class="p" [hidden]="h" [inert]="n - n || ''"></p>
<button class="t" (click)="n = n ? 0 : NaN"></button><button class="u" (click)="n = 2"></button></div>`)
  expect(html).not.toMatch(/disabled|<details open|hidden="0"/)
  expect(html).toContain('hidden="until-found" inert')
  $('button.u').dispatchEvent(new Event('click', { bubbles: true }))
  expect([$('button.b').getAttribute('disabled'), $('button.b').getAttribute('hidden'), $('details').getAttribute('open')]).toEqual(['2', '2', '2'])
  $('button.t').dispatchEvent(new Event('click', { bubbles: true }))
  $('button.t').dispatchEvent(new Event('click', { bubbles: true })) // 2 → 0 → NaN
  expect([$('button.b').hasAttribute('disabled'), $('button.b').hasAttribute('hidden'), $('details').hasAttribute('open')]).toEqual([false, false, false])
})

test('#831: a falsy value on a boolean attribute is removed in a spread or a passed attribute too (runtime, not only bindings)', async () => {
  const { attrValue } = await import('../../src/runtime/attrs.ts')
  expect([attrValue('disabled', 0), attrValue('Disabled', NaN), attrValue('hidden', ''), attrValue('hidden', 'until-found'), attrValue('open', 2)]).toEqual([null, null, '', 'until-found', '2'])
  const { $, html } = await mount(`<script>
  let attrs = state({ disabled: 0, hidden: 0 })
</script>
<div><button class="b" [...]="attrs">x</button><button class="u" (click)="attrs = { disabled: 1, hidden: 0 }"></button></div>`)
  expect(html).toContain('<button class="b" data-cl-a="0">x</button>')
  $('button.u').dispatchEvent(new Event('click', { bubbles: true }))
  expect([$('button.b').getAttribute('disabled'), $('button.b').hasAttribute('hidden')]).toEqual(['1', false])
})

test('#831: the media booleans disableremoteplayback and disablepictureinpicture go off for a falsy value, as the others do', () => {
  for (const name of ['disableremoteplayback', 'disablepictureinpicture']) {
    expect(attrValue(name, 0)).toBe(null)
    expect(attrValue(name, false)).toBe(null)
    expect(attrValue(name, '')).toBe('')
    expect(attrValue(name, true)).toBe(true)
  }
})

test('#831: <select [value]> marks the matching option selected on the server, by its value or its text', async () => {
  const src = (opts: string) => `<script lang="ts">
  const { v } = defProps<{ v: string }>()
</script>
<select [value]="v">${opts}</select>`
  const render = async (opts: string) => (await importCode(compile(src(opts), { file: 'x.tscl', target: 'server' }).code, 'sel-s')).render({ v: 'b' }) as string
  const text = await render('<option>a</option><option> b </option>')
  expect(text).not.toContain('value="b"')
  expect(text).toContain('<option selected> b </option>')
  expect(text).not.toContain('<option selected>a')
  expect(await render('<option value="a">A</option><option [value]="\'b\'">B</option>')).toMatch(/<option value="b" selected>B/)
  const { $, html } = await mount(`<script>
  let v = state('b')
</script>
<div><select [value]="v"><option>a</option><option>b</option></select><button (click)="v = 'a'">a</button></div>`)
  expect(html).toMatch(/<option[^>]* selected[^>]*>b</)
  expect($<HTMLSelectElement>('select').value).toBe('b')
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  expect($<HTMLSelectElement>('select').value).toBe('a')
})

test('#831: <select [value]> matches an option by its rendered text when the text has {{ }} in it', async () => {
  const src = `<script lang="ts">
  const { v, b } = defProps<{ v: string; b: string }>()
</script>
<select [value]="v"><option>a</option><option> x-{{ b }}  {{ null }}</option></select>`
  const html = (await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'sel-t')).render({ v: 'x-b', b: 'b' }) as string
  expect(html).toMatch(/<option selected> x-b {2}<\/option>/)
  expect(html).not.toContain('<option selected>a')
})

test('#831 review: <select [value]> matches an option whose text has entities by the text the browser reads', async () => {
  const src = `<script lang="ts">
  const { v, b } = defProps<{ v: string; b: string }>()
</script>
<select [value]="v"><option>Other</option><option>A &amp; B</option><option>&lt;{{ b }}&#62;</option><option>&#x41;&nbsp;Z</option><option>&copy; x</option></select>`
  const render = (await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'sel-e')).render as (p: object) => string
  expect(render({ v: 'A & B', b: 'b' })).toContain('<option selected>A &amp; B</option>')
  expect(render({ v: '<b>', b: 'b' })).toContain('<option selected>&lt;b&#62;</option>')
  // &nbsp; is not white space the browser trims or collapses
  expect(render({ v: 'A\u00a0Z', b: 'b' })).toContain('<option selected>&#x41;&nbsp;Z</option>')
  expect(render({ v: 'A Z', b: 'b' })).not.toContain('selected')
  // A named entity outside the few the compiler knows: no match rather than a wrong one
  expect(render({ v: '\u00a9 x', b: 'b' })).not.toContain('selected')
})

test('#831 review: numeric references in option text decode as HTML does (Windows-1252 for 0x80-0x9F, U+FFFD)', async () => {
  const src = `<script lang="ts">
  const { v } = defProps<{ v: string }>()
</script>
<select [value]="v"><option>Other</option><option>&#128;</option><option>&#x99;x</option><option>&#x81;y</option><option>&#0;a</option><option>&#xD800;b</option><option>&#x110000;c</option></select>`
  const render = (await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'sel-n')).render as (p: object) => string
  expect(render({ v: '\u20ac' })).toContain('<option selected>&#128;</option>')
  expect(render({ v: '\u2122x' })).toContain('<option selected>&#x99;x</option>')
  expect(render({ v: '\u0081y' })).toContain('<option selected>&#x81;y</option>') // no replacement for 0x81
  expect(render({ v: '\ufffda' })).toContain('<option selected>&#0;a</option>')
  expect(render({ v: '\ufffdb' })).toContain('<option selected>&#xD800;b</option>')
  expect(render({ v: '\ufffdc' })).toContain('<option selected>&#x110000;c</option>')
})

test('#831 review: rendered option text converts each value as the text renderer does (a Symbol, null)', async () => {
  const src = `<script lang="ts">
  const { v, n } = defProps<{ v: string; n: null }>()
</script>
<select [value]="v"><option>{{ Symbol('x') }}</option><option>a{{ n }}</option></select>`
  const render = (await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'sel-y')).render as (p: object) => string
  expect(render({ v: 'Symbol(x)', n: null })).toMatch(/<option selected>Symbol\(x\)<\/option><option>a<\/option>/)
  expect(render({ v: 'a', n: null })).toMatch(/<option>Symbol\(x\)<\/option><option selected>a<\/option>/)
})

test('#1017 review: an option\'s {{ }} text is evaluated once, for its `selected` and for the text it renders', async () => {
  const src = `<script lang="ts">
  const { v, next } = defProps<{ v: string; next: () => string }>()
</script>
<select [value]="v"><option>Other</option><option>{{ next() }}</option></select>`
  const render = (await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'sel-once')).render as (p: object) => string
  let n = 0
  expect(render({ v: '1', next: () => String(++n) })).toContain('<option selected>1</option>')
  expect(n).toBe(1)
})

test('#1017 review: an option with an interpolated value attribute is matched by that value, not its text', async () => {
  const src = `<script lang="ts">
  const { v, b } = defProps<{ v: string; b: string }>()
</script>
<select [value]="v"><option>Other</option><option value="x-{{ b }}">Label</option></select>`
  const render = (await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'sel-interp')).render as (p: object) => string
  expect(render({ v: 'Label', b: 'b' })).not.toContain('selected')
  expect(render({ v: 'x-b', b: 'b' })).toContain('<option value="x-b" selected>Label</option>')
})

test('#1017 review: the select\'s value is read where the select is, not inside a @for row whose item has its name', async () => {
  const src = `<script lang="ts">
  const { v } = defProps<{ v: string }>()
</script>
<select [value]="v">@for (v of ['a', 'b']; track v) {<option [value]="v">{{ v }}</option>}</select>`
  const html = (await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'sel-shadow')).render({ v: 'b' }) as string
  expect(html).toContain('<option value="a">a</option><option value="b" selected>b</option>')
  for (const binding of ['[value]', '[(value)]']) {
    const { $, html } = await mount(`<script>
  let v = state('b')
  let list = state(['a', 'b'])
</script>
<div><select ${binding}="v">@for (v of list; track v) {<option [value]="v">{{ v }}</option>}</select><button (click)="list = [...list, 'c']; v = 'c'">c</button></div>`)
    expect(html).toMatch(/<option value="a"[^>]*>(?:(?!<\/option>).)*<\/option>/)
    expect(html.match(/ selected/g)).toHaveLength(1)
    expect(html).toMatch(/<option value="b"[^>]* selected/)
    expect($<HTMLSelectElement>('select').value).toBe('b')
    $('button').dispatchEvent(new Event('click', { bubbles: true }))
    expect($<HTMLSelectElement>('select').value).toBe('c')
    expect([...$<HTMLSelectElement>('select').options].filter((o) => o.hasAttribute('selected')).map((o) => o.value)).toEqual(['c'])
  }
})

const SVG = 'http://www.w3.org/2000/svg'

test('#831: @if and @for inside <svg> in an island create SVG elements; <foreignObject> content stays HTML', async () => {
  const { $ } = await mount(`<script>
  let on = state(false); let xs = state([1])
</script>
<div><svg>@if (on) {<circle r="5"/>}<foreignObject>@if (on) {<p class="fo">x</p>}</foreignObject>@for (x of xs; track x) {<rect [width]="x"/>}</svg>
<button (click)="on = !on; xs = [...xs, 2]">go</button></div>`)
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  expect($('circle').namespaceURI).toBe(SVG)
  expect($('p.fo').namespaceURI).toBe('http://www.w3.org/1999/xhtml')
  const rects = [...document.querySelectorAll('rect')]
  expect(rects.map((r) => [r.namespaceURI, r.getAttribute('width')])).toEqual([[SVG, '1'], [SVG, '2']])
})

test('#1017 review: <desc> and <title> inside <svg> are HTML integration points: @if content in them stays HTML', async () => {
  const { $ } = await mount(`<script>
  let on = state(false)
</script>
<div><svg><desc>@if (on) {<span class="d">x</span>}</desc><title>@if (on) {<b class="t">y</b>}</title><g>@if (on) {<circle r="5"/>}</g></svg>
<button (click)="on = !on">go</button></div>`)
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  expect($('span.d').namespaceURI).toBe('http://www.w3.org/1999/xhtml')
  expect($('b.t').namespaceURI).toBe('http://www.w3.org/1999/xhtml')
  expect($('circle').namespaceURI).toBe(SVG)
})

test('#831: [indeterminate], an option\'s [selected], a media element\'s [muted] and [srcObject] set the property', async () => {
  const { $ } = await mount(`<script>
  let some = state(true); let pick = state('b'); let quiet = state(false); let stream = state(null)
</script>
<div><input type="checkbox" class="a" [indeterminate]="some"><input type="checkbox" class="b" [indeterminate]="true">
<select><option [selected]="pick === 'a'">a</option><option [selected]="pick === 'b'">b</option></select>
<video [muted]="quiet" [srcObject]="stream"></video>
<button (click)="some = false; pick = 'a'; quiet = true; stream = new MediaStream()">go</button></div>`)
  expect([$('input.a').indeterminate, $('input.b').indeterminate]).toEqual([true, true])
  expect($<HTMLSelectElement>('select').value).toBe('b')
  $<HTMLSelectElement>('select').value = 'b' // picked by hand: attributes no longer move the selection
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  expect($('input.a').indeterminate).toBe(false)
  expect($<HTMLSelectElement>('select').value).toBe('a')
  expect($<HTMLVideoElement>('video').muted).toBe(true)
  expect(($<HTMLVideoElement>('video') as unknown as { srcObject: unknown }).srcObject).toBeInstanceOf(MediaStream)
  expect($('video').hasAttribute('srcobject')).toBe(false)
  const client = compile('<script>\n  let on = state(true)\n</script>\n<div><option [selected]="on">a</option><video [muted]="on"></video><button (click)="on = !on">t</button></div>', { file: 'x.tscl', target: 'client' }).code
  expect(client).toContain('__cl_prop(__cl_root, 0, "selected"')
  expect(client).toContain('__cl_prop(__cl_root, 1, "muted"')
})

test('#831: a custom element takes objects and functions as properties; other values stay attributes', async () => {
  const { $, html } = await mount(`<script>
  let xs = state([1, 2]); let label = state('hi')
</script>
<div><my-el [items]="xs" [label]="label" [config]="{ a: 1 }" [render]="() => 1"></my-el><button (click)="xs = [3]; label = 'yo'">go</button></div>`)
  const el = $('my-el') as unknown as { items: unknown; config: unknown; render: unknown }
  expect(html).not.toMatch(/items=|config=|render=/i)
  expect(html).toContain('label="hi"')
  expect(el.items).toEqual([1, 2])
  expect(el.config).toEqual({ a: 1 })
  expect(typeof el.render).toBe('function')
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  expect(el.items).toEqual([3])
  expect($('my-el').getAttribute('label')).toBe('yo')
  expect($('my-el').hasAttribute('items')).toBe(false)
})

test('#831: [innerHTML], [outerHTML], [textContent] and [innerText] are build errors naming what to write', () => {
  for (const name of ['innerHTML', 'outerHTML', 'textContent', 'innerText']) {
    expect(() => compile(`<p [${name}]="x"></p>`, { file: 'x.tscl', target: 'server' })).toThrow(/content|\{\{/)
  }
})

test('#831: a property only the browser has, outside an island, is a warning', () => {
  const { warnings } = compile('<input type="checkbox" [indeterminate]="true">', { file: 'x.tscl', target: 'server' })
  expect(warnings.map((w) => w.message).join('\n')).toMatch(/indeterminate.*island/)
})

test('#1247: [indeterminate] writes no attribute on the server; the island sets the property and follows state', async () => {
  const { $, html } = await mount(`<script>
  let mixed = state(true)
</script>
<div><input type="checkbox" class="a" title="t" [indeterminate]="mixed" [data-x]="mixed ? 'y' : 'n'"><button (click)="mixed = !mixed">go</button></div>`)
  expect(html).not.toMatch(/indeterminate/i)
  expect(html).toContain('title="t"')
  expect(html).toContain('data-x="y"')
  expect(html).toMatch(/<input[^>]*data-cl-a="0"/)
  expect($('input.a').indeterminate).toBe(true)
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  expect($('input.a').indeterminate).toBe(false)
  expect($('input.a').getAttribute('data-x')).toBe('n')
  $('button').dispatchEvent(new Event('click', { bubbles: true }))
  expect($('input.a').indeterminate).toBe(true)
})

test('#1247: [srcObject] on audio and video writes no attribute on the server, in an island or not', async () => {
  const island = compile(`<script>
  let stream = state(null)
</script>
<div><video [srcObject]="stream" muted></video><audio [srcObject]="stream"></audio></div>`, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code
  const out: string = (await importCode(island, 'srcobject-s')).render({})
  expect(out).not.toMatch(/srcobject/i)
  expect(out).toMatch(/<video[^>]*muted/)
  const plain = compile('<div><input type="checkbox" [indeterminate]="true" name="n"><video [srcObject]="null"></video></div>', { file: 'x.tscl', target: 'server' }).code
  const flat: string = (await importCode(plain, 'srcobject-plain')).render({})
  expect(flat).not.toMatch(/indeterminate|srcobject|data-cl-a/i)
  expect(flat).toContain('name="n"')
})

test('#831: a tag named like an Object.prototype key (constructor, toString) binds an attribute, not a property', async () => {
  const { generateTs } = await import('../../src/check/generate.ts')
  for (const tag of ['constructor', 'toString']) {
    const src = `<${tag} [title]="'x'"></${tag}>`
    const { code } = compile(src, { file: 'x.tscl', target: 'server' })
    expect((await importCode(code, 'proto-tag')).render({})).toContain('title="x"')
    expect(() => generateTs(src, 'x.tscl')).not.toThrow()
  }
  expect(() => compile('@extends constructor\n<button></button>', { file: 'x.tscl', target: 'server' })).toThrow(/@extends constructor/)
})

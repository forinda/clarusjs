// @vitest-environment happy-dom
// $slots: a template tests whether a slot was given content (`@if ($slots.head)`). It is fixed for a render, so in an
// island an @if that reads only $slots is chosen on the server and never re-rendered: a <slot /> may sit inside it.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const server = (source: string, file: string) => compile(source, { file, target: 'server', clientUrl: `/${file}.js` }).code
const client = (source: string, file: string) => compile(source, { file, target: 'client' }).code
const compileError = (source: string) => {
  try { compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/c.js' }) } catch (e) { return (e as ClarusError).message }
  throw new Error('expected compile to throw')
}

const card = `<div class="card">@if ($slots.head) { <header><slot name="head" /></header> }<slot />@if (!$slots.default) { <p>empty</p> }</div>`

async function page(source: string, deps: Record<string, string>) {
  const { render } = await importCode(server(source, 'page.tscl'), 'filled-page', deps)
  return (render({}) as string).replace(/>\s+/g, '>').replace(/\s+</g, '<')
}

test('a stateless component reads $slots: a wrapper only around content it was given', async () => {
  const deps = { './card.tscl': server(card, 'card.tscl') }
  expect(await page(`@import card from './card.tscl'\n<card>@slot('head') { <b>T</b> }body</card>`, deps)).toBe('<div class="card"><header><b>T</b></header>body</div>')
  expect(await page(`@import card from './card.tscl'\n<card />`, deps)).toBe('<div class="card"><p>empty</p></div>')
})

test('$slots names only the slots the component has, each a boolean', async () => {
  const out = server(card, 'card.tscl')
  expect(out).toContain('const $slots = { "head": !!__cl_slots?.["head"], "default": !!__cl_slots?.["default"] };')
  expect(server('<div><slot /></div>', 'plain.tscl')).not.toContain('$slots')
})

const field = `<script>
  let n = state(0)
</script>
<div class="field">
  @if ($slots.prefix) {
    <span class="pre"><slot name="prefix" /></span>
    <button class="inside" (click)="n++">{{ n }}</button>
  }
  <button class="more" (click)="n++">{{ n }}</button>
  @if ($slots.help) { <p class="help"><slot name="help" /></p> } @else { <p class="nohelp">{{ n * 2 }}</p> }
</div>
`

test('in an island, an @if on $slots alone holds a <slot />, is chosen on the server, and its parts are wired', async () => {
  const deps = { './field.tscl': server(field, 'field.tscl') }
  const c = await importCode(client(field, 'field.tscl'), 'filled-c')
  document.body.innerHTML = await page(`@import field from './field.tscl'\n<field>@slot('prefix') { <i>$</i> }</field>`, deps)
  expect(document.querySelector('.pre')!.innerHTML.replace(/<!--[^>]*-->/g, '').trim()).toBe('<i>$</i>')
  expect(document.querySelector('.help')).toBeNull()
  await attachAll(document, async () => c)
  ;(document.querySelector('.inside') as HTMLElement).click()
  ;(document.querySelector('.more') as HTMLElement).click()
  expect(document.querySelector('.inside')!.textContent).toBe('2')
  expect(document.querySelector('.nohelp')!.textContent).toBe('4')
})

test('in an island, the branch not rendered is not wired, and no block markers are written for it', async () => {
  const deps = { './field.tscl': server(field, 'field.tscl') }
  const c = await importCode(client(field, 'field.tscl'), 'filled-c2')
  document.body.innerHTML = await page(`@import field from './field.tscl'\n<field>@slot('help') { <em>h</em> }</field>`, deps)
  expect(document.body.innerHTML).not.toMatch(/<!--\[b\d/)
  expect(document.querySelector('.inside')).toBeNull()
  await attachAll(document, async () => c)
  ;(document.querySelector('.more') as HTMLElement).click()
  expect(document.querySelector('.more')!.textContent).toBe('1')
  expect(document.querySelector('.help')!.textContent!.trim()).toBe('h')
})

test('an island sends which of its slots were filled with its state, only when its template reads $slots', () => {
  expect(server(field, 'field.tscl')).toMatch(/\{ n, \$slots \}/)
  expect(server('<script>let n = state(0)</script><div>\n<button (click)="n++">{{ n }}</button><slot />\n</div>', 'x.tscl')).not.toContain('$slots')
})

test('a <slot /> in an island\'s @if that also reads state is still an error', () => {
  expect(compileError('<script>let n = state(0)</script>\n<div>@if ($slots.a && n) { <slot name="a" /> }</div>')).toMatch(/outside @if, @for and @await/)
})

test('a script that declares its own $slots keeps it', () => {
  expect(server('<script>const $slots = { a: true }</script>\n<p>{{ $slots.a }}</p>', 'x.tscl')).not.toContain('!!__cl_slots')
})

test('the script reads $slots too: a function the template calls', async () => {
  const src = `<script>\n  let n = state(0)\n  const label = () => ($slots.help ? 'with help' : 'plain') + n\n</script>\n<div>\n<b (click)="n++">{{ label() }}</b><slot name="help" />\n</div>`
  const { render } = await importCode(server(`@import x from './x.tscl'\n<x>@slot('help') { h }</x>`, 'page.tscl'), 'filled-script', { './x.tscl': server(src, 'x.tscl') })
  document.body.innerHTML = render({})
  await attachAll(document, async () => importCode(client(src, 'x.tscl'), 'filled-script-c'))
  ;(document.querySelector('b') as HTMLElement).click()
  expect(document.querySelector('b')!.textContent).toBe('with help1')
})

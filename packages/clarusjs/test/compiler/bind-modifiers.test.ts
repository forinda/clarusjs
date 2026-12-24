// @vitest-environment happy-dom
// #833 item 8: [(value.trim)], [(value.number)] and [(value.lazy)] on a native field, as Vue's v-model modifiers:
// compiled into the write-back, no runtime bytes.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

async function mount(src: string, name: string) {
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, name + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, name + '-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  return () => document.querySelector('output')!.textContent
}
const type = (el: HTMLInputElement | HTMLTextAreaElement, v: string, ev = 'input') => { el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })) }

test('.trim writes the value without the spaces around it; the field keeps what was typed', async () => {
  const out = await mount(`<script>\n  let name = state('')\n</script>\n<div>\n<input placeholder="Name" [(value.trim)]="name" /><output>[{{ name }}]</output>\n</div>\n`, 'trim')
  const input = document.querySelector('input')!
  input.focus() // typed in: what's typed stays as it is
  type(input, '  Ada  ')
  await Promise.resolve()
  expect(out()).toBe('[Ada]')
  expect(input.value).toBe('  Ada  ')
})

test('.number writes a number from a text field (a value that isn\'t one stays a string)', async () => {
  const out = await mount(`<script lang="ts">\n  let n = state<number | string>(0)\n</script>\n<div>\n<input placeholder="0" [(value.number)]="n" /><output>{{ typeof n }}:{{ n }}</output>\n</div>\n`, 'number')
  const input = document.querySelector('input')!
  type(input, '42.5')
  await Promise.resolve()
  expect(out()).toBe('number:42.5')
  type(input, 'abc')
  await Promise.resolve()
  expect(out()).toBe('string:abc')
})

test('.lazy writes on change (the field left), not on each keystroke; it combines with .trim', async () => {
  const out = await mount(`<script>\n  let q = state('')\n</script>\n<div>\n<textarea placeholder="Note" [(value.lazy.trim)]="q"></textarea><output>[{{ q }}]</output>\n</div>\n`, 'lazy')
  const area = document.querySelector('textarea')!
  type(area, ' hi ')
  await Promise.resolve()
  expect(out()).toBe('[]')
  type(area, ' hi ', 'change')
  await Promise.resolve()
  expect(out()).toBe('[hi]')
})

test('a modifier where it means nothing, or one that isn\'t one, is a located error', () => {
  const at = (s: string) => { try { compile(s, { file: 'x.tscl', target: 'client' }); return '' } catch (e) { return (e as ClarusError).message } }
  const island = (t: string) => `<script>\n  let v = state('')\n</script>\n${t}\n`
  expect(at(island('<input [(value.trimm)]="v" />'))).toMatch(/^x\.tscl:4:8 .*unknown modifier \.trimm on \[\(value\)\]: use \.trim, \.number or \.lazy/)
  expect(at(island('<input type="checkbox" [(checked.trim)]="v" />'))).toMatch(/\.trim is for \[\(value\)\] on a text field or <textarea>/)
  expect(at(island('<select [(value.number)]="v"></select>'))).toMatch(/\.number is for \[\(value\)\] on a text field or <textarea>/)
})

test('a [value] on an element whose value is a number (<progress>, <meter>) still attaches and updates', async () => {
  const errors: unknown[] = []
  const was = console.error
  console.error = (...a: unknown[]) => { errors.push(a) }
  try {
    await mount(`<script>let n = state(0.25)</script><div>\n<progress max="1" [value]="n"></progress><button (click)="n = 0.75">go</button>\n</div>`, 'progress-value')
    ;(document.querySelector('button') as HTMLElement).click()
    await Promise.resolve()
    expect(errors).toEqual([])
    expect(document.querySelector('progress')!.getAttribute('value')).toBe('0.75')
  } finally { console.error = was }
})

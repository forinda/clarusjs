// @vitest-environment happy-dom
// {{ value }} shows an object or array as JSON, as Vue's toDisplayString does, on the server and in the browser alike:
// arrays, plain objects, Maps and Sets as JSON indented by 2; an object with its own toString() (a Date, a URL) by it;
// null and undefined as nothing.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { display } from '../../src/runtime/display.ts'
import { escape } from '../../src/runtime/html.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

test('display: arrays and plain objects as JSON indented by 2, others by their own toString()', () => {
  expect(display({ a: 1, b: [true, null] })).toBe('{\n  "a": 1,\n  "b": [\n    true,\n    null\n  ]\n}')
  expect(display([1, 'x'])).toBe('[\n  1,\n  "x"\n]')
  expect(display([])).toBe('[]')
  expect(display(Object.assign(Object.create(null), { a: 1 }))).toBe('{\n  "a": 1\n}')
  expect(display(new Map([['k', 1]]))).toBe('{\n  "Map(1)": {\n    "k =>": 1\n  }\n}')
  expect(display(new Set([1]))).toBe('{\n  "Set(1)": [\n    1\n  ]\n}')
  expect(display({ s: new Set(['a']) })).toBe('{\n  "s": {\n    "Set(1)": [\n      "a"\n    ]\n  }\n}')
  const d = new Date(0)
  expect(display(d)).toBe(String(d))
  expect(display(new URL('https://a.test/x'))).toBe('https://a.test/x')
  expect(display({ toString: () => 'own' })).toBe('own')
  expect(display(null)).toBe('')
  expect(display(undefined)).toBe('')
  expect(display(0)).toBe('0')
  expect(display(false)).toBe('false')
  expect(display('<b>')).toBe('<b>')
})

test('escape: an object in a hole is its JSON, escaped', () => {
  expect(escape({ html: '<b>' })).toBe('{\n  &quot;html&quot;: &quot;&lt;b&gt;&quot;\n}')
  expect(escape(['a'])).toBe('[\n  &quot;a&quot;\n]')
})

const island = `<script lang="ts">
  let user = state({ name: 'Ada' })
  let tags = state(['a'])
</script>
<div>
  <p class="user">{{ user }}</p>
  @if (tags.length) {
    <p class="tags">{{ tags }}</p>
  }
  <button class="set" (click)="user = { name: 'Bo' }; tags = ['a', 'b']">set</button>
</div>`

test('an island shows the same JSON as the server, before and after an update (text holes and re-rendered blocks)', async () => {
  const s = await importCode(compile(island, { file: 'disp.tscl', target: 'server', clientUrl: '/disp.tscl' }).code, 'disp-s')
  document.body.innerHTML = s.render({})
  const text = (sel: string) => document.querySelector(sel)!.textContent
  expect(text('.user')).toBe('{\n  "name": "Ada"\n}')
  expect(text('.tags')).toBe('[\n  "a"\n]')
  const c = await importCode(compile(island, { file: 'disp.tscl', target: 'client' }).code, 'disp-c')
  await attachAll(document, async () => c)
  expect(text('.user')).toBe('{\n  "name": "Ada"\n}')
  ;(document.querySelector('.set') as HTMLElement).click()
  expect(text('.user')).toBe('{\n  "name": "Bo"\n}')
  expect(text('.tags')).toBe('[\n  "a",\n  "b"\n]')
})

test('review: Map keys that print alike keep both entries; values JSON can\'t take fall back to String()', () => {
  const both = display(new Map<unknown, string>([[1, 'a'], ['1', 'b']]))
  expect(both).toContain('"a"')
  expect(both).toContain('"b"')
  const cyclic: Record<string, unknown> = { a: 1 }
  cyclic.self = cyclic
  expect(display(cyclic)).toBe('[object Object]')
  expect(display({ n: 1n })).toBe('[object Object]')
  expect(display({ toJSON: () => undefined })).toBe('[object Object]')
})

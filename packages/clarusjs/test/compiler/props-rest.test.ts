// @vitest-environment happy-dom
// #830 P1: const props = defProps<T>() binds no other names, so the script may destructure it, rest included:
// const { tone, ...rest } = props. The prop locals the compiler writes carry the __cl_ prefix.
import { beforeEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

beforeEach(() => { document.body.innerHTML = '' })
const strip = (html: string) => html.replace(/<!--.*?-->/g, '')

test('the server destructures the props object with a rest element', async () => {
  const src = `<script lang="ts">
  const props = defProps<{ tone?: string; label?: string }>(() => ({ tone: 'a', label: '' }))
  const { tone, ...rest } = props
</script>
<div [data-tone]="tone" [title]="rest.label">{{ tone }} {{ rest.label }}</div>
`
  const server = await importCode(compile(src, { file: 'rest.tscl', target: 'server', clientUrl: '/x?import' }).code, 'props-rest-s')
  expect(strip(server.render({ label: 'L' }))).toMatch(/<div data-tone="a" title="L"[^>]*>a L<\/div>/)
})

test('an island destructures its props object (rest included), on the server and in the browser', async () => {
  const src = `<script lang="ts">
  const props = defProps<{ tone?: string; label?: string }>(() => ({ tone: 'a', label: '' }))
  const { tone, ...rest } = props
  let count = state(0)
</script>
<button [data-tone]="tone" (click)="count++">{{ tone }} {{ rest.label }} {{ count }}</button>
`
  const server = await importCode(compile(src, { file: 'rest-island.tscl', target: 'server', clientUrl: '/x?import' }).code, 'props-rest-is')
  const html: string = server.render({ tone: 'b', label: 'L' })
  expect(strip(html)).toContain('>b L 0</button>')
  const client = await importCode(compile(src, { file: 'rest-island.tscl', target: 'client' }).code, 'props-rest-ic')
  document.body.innerHTML = html
  client.attach(document.querySelector('cl-island'), { tone: 'b', label: 'L' })
  document.querySelector('button')!.click()
  expect(document.querySelector('button')!.textContent).toBe('b L 1')
})

test('a script name that is also a prop name is the script\'s own', async () => {
  const src = `<script lang="ts">
  const props = defProps<{ tone?: string }>(() => ({ tone: 'a' }))
  const tone = props.tone + '!'
  let count = state(0)
</script>
<button (click)="count++">{{ tone }} {{ props.tone }} {{ count }}</button>
`
  const server = await importCode(compile(src, { file: 'own.tscl', target: 'server', clientUrl: '/x?import' }).code, 'props-own-s')
  expect(strip(server.render({ tone: 'b' }))).toContain('>b! b 0</button>')
  const client = await importCode(compile(src, { file: 'own.tscl', target: 'client' }).code, 'props-own-c')
  document.body.innerHTML = server.render({ tone: 'b' })
  client.attach(document.querySelector('cl-island'), { tone: 'b' })
  document.querySelector('button')!.click()
  expect(document.querySelector('button')!.textContent).toBe('b! b 1')
})

// #1730 review (the devtools runner, #1726): a prop the script also names (let method = state('')) is still an input
// its parent updates: props.method follows new props, in effects too
test('a prop the script also declares follows its parent\'s new props', async () => {
  const src = `<script lang="ts">
  const props = defProps<{ method?: string }>()
  let method = state('')
  effect(() => { method = props.method ?? 'none' })
</script>
<button (click)="method = method">{{ method }}</button>
`
  const server = await importCode(compile(src, { file: 'same-name.tscl', target: 'server', clientUrl: '/x?import' }).code, 'props-same-s')
  const html: string = server.render({ method: 'POST' })
  const client = await importCode(compile(src, { file: 'same-name.tscl', target: 'client' }).code, 'props-same-c')
  document.body.innerHTML = html
  const update = client.attach(document.querySelector('cl-island'), { method: 'POST' })
  expect(document.querySelector('button')!.textContent).toBe('POST')
  update({ method: 'GET' })
  expect(document.querySelector('button')!.textContent).toBe('GET')
})

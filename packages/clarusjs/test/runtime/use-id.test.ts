// @vitest-environment happy-dom
// #1526: useId() in the browser: its own counter (cl-b0…), and an island keeps the id the server made (it travels in
// s=). The server's request counter: use-id-server.test.ts.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { useId } from '../../src/runtime/index.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

test('in the browser ids come from their own counter, cl-b', () => {
  const a = useId()
  expect(a).toMatch(/^cl-b\d+$/)
  expect(useId()).not.toBe(a)
})

let n = 0
async function island(src: string) {
  const id = `useid${n++}`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, id + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  const html: string = s.render({}) // no request here: a cl-b id, which attach must keep all the same
  document.body.innerHTML = html
  await attachAll(document, async () => c)
  return html
}

test("an island's attach keeps the id the server made", async () => {
  const html = await island(`<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const id = useId()
  let shown = state('')
</script>
<div><label [for]="id">Name</label><input [id]="id" /><button (click)="shown = id">show</button><output>{{ shown }}</output></div>`)
  const made = / for="([^"]+)"/.exec(html)![1]
  expect(made).toMatch(/^cl-b\d+$/)
  expect(document.querySelector('label')!.getAttribute('for')).toBe(made)
  document.querySelector('button')!.click()
  await Promise.resolve()
  expect(document.querySelector('output')!.textContent).toBe(made)
})

test('an id made in a branch the browser renders comes from the browser counter', async () => {
  const html = await island(`<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const id = useId()
  let open = state(false)
</script>
<div><button [aria-controls]="id" (click)="open = true">open</button>@if (open) {<p [id]="useId()">x</p>}</div>`)
  document.querySelector('button')!.click()
  await Promise.resolve()
  const made = / aria-controls="([^"]+)"/.exec(html)![1]
  expect(document.querySelector('button')!.getAttribute('aria-controls')).toBe(made)
  expect(document.querySelector('p')!.id).toMatch(/^cl-b\d+$/)
  expect(document.querySelector('p')!.id).not.toBe(made)
})


test.each([
  ['an aliased import', "import { useId as uid } from 'clarusjs/runtime'\n  const id = uid()"],
  ['a declaration with other declarators', "import { useId } from 'clarusjs/runtime'\n  const id = useId(), title = 'Name'"],
  ['a let the script never assigns', "import { useId } from 'clarusjs/runtime'\n  let id = useId()"],
])("an island's attach keeps the server's id from %s (b24 review)", async (_, decl) => {
  const html = await island(`<script lang="ts">
  ${decl}
  let shown = state('')
</script>
<div><label [for]="id">Name</label><button (click)="shown = id">show</button><output>{{ shown }}</output></div>`)
  const made = / for="([^"]+)"/.exec(html)![1]
  document.querySelector('button')!.click()
  await Promise.resolve()
  expect(document.querySelector('output')!.textContent).toBe(made)
})

test.each([
  ["import { useId as uid } from 'clarusjs/runtime'\n  const id = uid()"],
  ["import { useId } from 'clarusjs/runtime'\n  let id = useId()"],
])('a script that only makes ids is stateless: %s (b24 review)', (decl) => {
  const src = `<script lang="ts">\n  ${decl}\n</script>\n<label [for]="id">Name</label>\n`
  expect(compile(src, { file: 'x.tscl', target: 'client' }).code.trim()).toBe('export {}')
})

test("a let id the script assigns again isn't the server's: attach runs its script as written (b24 review)", () => {
  const src = `<script lang="ts">\n  import { useId } from 'clarusjs/runtime'\n  let id = useId()\n  id = id + '-x'\n</script>\n<label [for]="id">Name</label>\n`
  expect(compile(src, { file: 'x.tscl', target: 'client' }).code).not.toContain('__cl_state.id')
})

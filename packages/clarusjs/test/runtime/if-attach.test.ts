// @vitest-environment happy-dom
// #1114: an @if at attach. The same branch as the server's keeps its nodes (what was typed, focus) and updates its
// holes in place; a different branch replaces it, and in dev a warning names a field the visitor had changed or focused.
import { afterEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })
let n = 0
async function serverThenBrowser(src: string, before: () => void) {
  const id = `ifa${n++}`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, id + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  ;(globalThis as { onServer?: boolean }).onServer = true
  document.body.innerHTML = s.render({})
  ;(globalThis as { onServer?: boolean }).onServer = false
  before()
  await attachAll(document, async () => c)
}

test('the same branch keeps its nodes: typed text, focus, the element itself; a hole the browser sees differently updates in place', async () => {
  let field!: HTMLInputElement
  await serverThenBrowser(`<script>
  let ready = state(true)
  const label = derived(() => (globalThis.onServer ? 'server' : 'browser'))
  let n = state(0)
</script>
<div>@if (ready) {<label>{{ label }} <input name="q" /></label>}</div>`, () => {
    field = document.querySelector('input')!
    field.value = 'typed'
    field.focus()
  })
  expect(document.querySelector('input')).toBe(field)
  expect(field.value).toBe('typed')
  expect(document.activeElement).toBe(field)
  expect(document.querySelector('label')!.textContent).toContain('browser')
})

test('a different branch replaces it; in dev a warning names the field the visitor had changed', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await serverThenBrowser(`<script>
  const ready = derived(() => !!globalThis.onServer)
  let n = state(0)
</script>
<div>@if (ready) {<input name="q" />} @else {<p>gone</p>}</div>`, () => {
    document.querySelector('input')!.value = 'typed'
  })
  expect(document.querySelector('p')!.textContent).toBe('gone')
  expect(warn.mock.calls.flat().join(' ')).toMatch(/@if.*input name="q".*another branch/s)
})

test('#1331 review: untouched fields whose value the browser fills in (a range, a select without selected) are not reported', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await serverThenBrowser(`<script>
  const ready = derived(() => !!globalThis.onServer)
  let n = state(0)
</script>
<div>@if (ready) {<div><input type="range" name="r" /><select name="s"><option>a</option><option>b</option></select></div>} @else {<p>gone</p>}</div>`, () => {})
  expect(document.querySelector('p')!.textContent).toBe('gone')
  expect(warn).not.toHaveBeenCalled()
})

test('#1331 review: a form with a control named querySelectorAll is replaced, not an error', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await serverThenBrowser(`<script>
  const ready = derived(() => !!globalThis.onServer)
  let n = state(0)
</script>
<div>@if (ready) {<form><input name="querySelectorAll" /></form>} @else {<p>gone</p>}</div>`, () => {
    ;(document.querySelector('input') as HTMLInputElement).value = 'typed'
  })
  expect(document.querySelector('p')!.textContent).toBe('gone')
  expect(warn.mock.calls.flat().join(' ')).toMatch(/querySelectorAll/)
})

test('#1331 review: a file input with a value attribute and an untouched list box (size > 1) are replaced quietly', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await serverThenBrowser(`<script>
  const ready = derived(() => !!globalThis.onServer)
  let n = state(0)
</script>
<div>@if (ready) {<div><input type="file" name="f" value="x" /><select name="s" size="3"><option>a</option><option>b</option></select></div>} @else {<p>gone</p>}</div>`, () => {})
  expect(document.querySelector('p')!.textContent).toBe('gone')
  expect(warn).not.toHaveBeenCalled()
})

test('#1331 review: a list box (size > 1) where the visitor picked the first option is reported', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await serverThenBrowser(`<script>
  const ready = derived(() => !!globalThis.onServer)
  let n = state(0)
</script>
<div>@if (ready) {<select name="s" size="3"><option>a</option><option>b</option></select>} @else {<p>gone</p>}</div>`, () => {
    document.querySelector('select')!.selectedIndex = 0
  })
  expect(warn.mock.calls.flat().join(' ')).toMatch(/select name="s"/)
})

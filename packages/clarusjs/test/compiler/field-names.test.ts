// #1754: a field bound with [(value)] or [(checked)] gets a `name` from its path, so the form posts something
// meaningful before JavaScript or without it; the server parses dotted names to nested data.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

let n = 0
const render = async (src: string) => (await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, `fn-${n++}`)).render({}) as string

test('a bound field is named by its path', async () => {
  const html = await render(`<script>\nlet account = state({ email: '', terms: false, rows: [{ name: 'a' }] })\n</script>
<form><input [(value)]="account.email" /><input type="checkbox" [(checked)]="account.terms" />
@for (r of account.rows; track $index) {<input [(value)]="account.rows[$index].name" />}</form>`)
  expect(html).toMatch(/<input name="email"[^>]*data-cl-path="email"/)
  expect(html).toMatch(/name="terms"/)
  expect(html).toMatch(/name="rows\.0\.name"/)
})

test('an author\'s own name wins; a field bound to the whole value or to a @model has none', async () => {
  const html = await render(`<script>\nlet account = state({ email: '' })\nlet q = state('')\n</script>
<form><input name="mail" [(value)]="account.email" /><input [(value)]="q" /></form>`)
  expect(html.match(/name="/g)).toHaveLength(1)
  expect(html).toContain('name="mail"')
})

test('a key with markup characters in it is escaped in the name', async () => {
  const html = await render(`<script>\nlet account = state({ 'a<b': '' })\n</script>\n<form><input [(value)]="account['a<b']" /></form>`)
  expect(html).toContain('name="a&lt;b"')
})

test('a field that may hold a secret (a password, a bound [type], a one-time code, a card) is named only in a form that posts', async () => {
  const fields = `<input type="password" [(value)]="a.pass" /><input [type]="t" [(value)]="a.any" /><input autocomplete="one-time-code" [(value)]="a.code" /><input autocomplete="cc-number" [(value)]="a.card" /><input [(value)]="a.email" />`
  const src = (form: string) => `<script>\nlet a = state({ pass: '', any: '', code: '', card: '', email: '' })\nlet t = state('text')\n</script>\n${form.replace('X', fields)}`
  const get = await render(src('<form>X</form>'))
  expect(get.match(/ name="[^"]*"/g)).toEqual([' name="email"']) // a GET puts its fields in the URL
  const post = await render(src('<form method="POST" action="/x">X</form>'))
  expect(post.match(/ name="[^"]*"/g)).toEqual([' name="pass"', ' name="any"', ' name="code"', ' name="card"', ' name="email"'])
})

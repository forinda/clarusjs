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

test('a field that may hold a secret is never named for you: a password (any case), a [type] or [autocomplete] known only when rendered, a sensitive autocomplete, a spread', async () => {
  const fields = `<input type="password" [(value)]="a.pass" /><input TYPE="Password" [(value)]="a.pass2" /><input [type]="t" [(value)]="a.any" /><input autocomplete="one-time-code" [(value)]="a.code" /><input autoComplete="cc-number" [(value)]="a.card" /><input [autocomplete]="t" [(value)]="a.auto" /><input [...]="extra" [(value)]="a.spread" /><input type="email" autocomplete="email" [(value)]="a.email" />`
  const src = (form: string) => `<script>\nlet a = state({ pass: '', pass2: '', any: '', code: '', card: '', auto: '', spread: '', email: '' })\nlet t = state('text')\nconst extra = {}\n</script>\n${form.replace('X', fields)}`
  // A form's method can be overridden (a button's formmethod, a field's form=""): no exception for method="post"
  for (const form of ['<form>X</form>', '<form method="post" action="/x">X</form>']) {
    expect((await render(src(form))).match(/ name="[^"]*"/g)).toEqual([' name="email"'])
  }
})

test('a component whose root is the field takes the attributes it is passed (a type="password" among them): it is never named for you', async () => {
  const html = await render(`<script>\nlet a = state({ x: '' })\n</script>\n<input [(value)]="a.x" />`)
  expect(html).not.toContain(' name=')
})

test('#1777 review: a type or autocomplete written with character references is read as the browser reads it', async () => {
  const html = await render(`<script>\nlet a = state({ p: '', c: '', o: '', ok: '' })\n</script>\n<form><input type="pass&#119;ord" [(value)]="a.p" /><input autocomplete="one&#45;time-code" [(value)]="a.c" /><input type="te&copy;t" [(value)]="a.o" /><input type="te&#120;t" [(value)]="a.ok" /></form>`)
  expect(html.match(/ name="[^"]*"/g)).toEqual([' name="ok"']) // one it can't decode (&copy;) counts as a secret
})

test('#1777 review: a bound radio gets no name: radios outside a form group by name across islands, so two instances would clear each other', async () => {
  const html = await render(`<script>\nlet s = state({ mode: 'a' })\n</script>\n<div><input type="radio" value="a" [(checked)]="s.mode" /><input TYPE="Radio" value="b" [(checked)]="s.mode" /></div>`)
  expect(html).not.toContain(' name=')
})

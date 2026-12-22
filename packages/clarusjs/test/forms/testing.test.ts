// @vitest-environment happy-dom
// clarusjs/forms/testing (#1759): mountForm() mounts a form's HTML, connects the engine over its values, and drives
// it as a user would (type, leave, submit), so a form is unit-tested without a compiled component or a browser.
import { afterEach, expect, test } from 'vitest'
import { mountForm } from '../../src/forms/testing.ts'

afterEach(() => { document.body.innerHTML = '' })

const html = `<form><div data-cl-field><label>Email <input type="email" required data-cl-path="email"></label> <small data-cl-message></small></div>
  <label><input type="checkbox" data-cl-path="terms"> Terms</label></form>`

test('a native constraint shows once the field is left; typing writes the value and clears it', async () => {
  const m = mountForm(html, { email: '', terms: false })
  expect(m.form.error('email')).toBe('')
  m.leave('email')
  await m.flush()
  expect(m.form.error('email')).toBe('Constraints not satisfied')
  expect(m.field('email').getAttribute('aria-invalid')).toBe('true')
  m.type('email', 'a@b.c')
  m.type('terms', true)
  await m.flush()
  expect(m.values.get()).toEqual({ email: 'a@b.c', terms: true })
  expect((m.field('terms') as HTMLInputElement).checked).toBe(true)
  expect(m.form.error('email')).toBe('')
  expect(m.root.querySelector<HTMLElement>('[data-cl-message]')!.hidden).toBe(true)
  m.dispose()
  expect(m.root.isConnected).toBe(false)
})

test('submit checks the schema and calls the submit option with the values; its server errors land', async () => {
  const sent: unknown[] = []
  const schema = { '~standard': { version: 1 as const, vendor: 't', validate: (v: any) => (v.email.endsWith('.c') ? { value: v } : { issues: [{ message: 'Bad domain.', path: ['email'] }] }) } }
  const m = mountForm(html.replace(' required', ''), { email: 'a@b.x', terms: false }, {
    schema, submit: (v) => { sent.push(v); return { errors: { email: 'Taken.' } } },
  })
  expect(await m.submit()).toBe(false)
  expect(m.form.error('email')).toBe('Bad domain.')
  m.type('email', 'a@b.c')
  expect(await m.submit()).toBe(false)
  expect(sent).toEqual([{ email: 'a@b.c', terms: false }])
  expect(m.form.error('email')).toBe('Taken.')
})

test('two mounted forms stay apart, and a field that is not there says so', () => {
  const a = mountForm(html, { email: '', terms: false })
  const b = mountForm(html, { email: '', terms: false })
  a.type('email', 'x')
  expect((b.field('email') as HTMLInputElement).value).toBe('')
  expect(() => a.field('nope')).toThrow(/no field with data-cl-path="nope"/)
})

test('the controls show the values, as a [(value)] binding does: given at mount, and after reset() (#1774 review)', async () => {
  const m = mountForm('<form><input required data-cl-path="email"> <input type="checkbox" data-cl-path="terms"></form>', { email: 'a@b.co', terms: true })
  expect(m.field('email').value).toBe('a@b.co')
  expect(m.field('terms').checked).toBe(true)
  expect(await m.submit()).toBe(true)
  m.type('email', 'x@y.z')
  m.form.reset()
  expect(m.field('email').value).toBe('a@b.co')
  m.dispose()
})

test('type() on a number field writes a number, as the compiled binding does; empty stays a string (#1774 review)', () => {
  const m = mountForm('<form><input type="number" data-cl-path="qty"></form>', { qty: 1 as number | string })
  m.type('qty', '2')
  expect(m.values.get().qty).toBe(2)
  m.type('qty', '')
  expect(m.values.get().qty).toBe('')
  m.dispose()
})

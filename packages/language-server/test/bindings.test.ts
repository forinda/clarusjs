// The binding forms the HTML service offers (#831): each named for what it sets, and ARIA's values in static attributes.
import { getDefaultHTMLDataProvider } from 'vscode-html-languageservice'
import { ROLES } from 'clarusjs/compiler'
import { expect, test } from 'vitest'
import { bindingsProvider } from '../src/bindings.ts'

const provider = bindingsProvider()
const doc = (tag: string, name: string) => {
  const d = provider.provideAttributes(tag).find((a) => a.name === name)?.description
  return typeof d === 'string' ? d : d?.value
}

test('[x] is an attribute binding unless the compiler sets a property, and says what null and false do', () => {
  expect(doc('div', '[title]')).toMatch(/^Attribute binding: sets the `title` attribute from an expression, kept up to date\. `null`, `undefined` or `false` removes it\./)
  expect(doc('button', '[disabled]')).toMatch(/^Attribute binding: sets the `disabled` attribute .*`true` adds it; `false`, `0`, `null` or `undefined` removes it\./)
  expect(doc('div', '[aria-expanded]')).toMatch(/`true` writes "true", `false` writes "false"; `null` or `undefined` removes it\./)
  expect(doc('div', '[translate]')).toMatch(/`true` writes "yes", `false` writes "no"/)
  expect(doc('input', '[value]')).toMatch(/^Attribute binding: sets the `value` attribute and the field's current value/)
  for (const [tag, name] of [['div', 'title'], ['button', 'disabled'], ['a', 'href'], ['input', 'value']]) expect(doc(tag, `[${name}]`)).not.toMatch(/Property binding/)
})

test('[x] is a property binding where the compiler sets one: selected, muted, indeterminate, a custom element\'s', () => {
  expect(doc('option', '[selected]')).toMatch(/^Property binding: sets the `selected` property/)
  expect(doc('video', '[muted]')).toMatch(/^Property binding: sets the `muted` property/)
  expect(doc('input', '[indeterminate]')).toMatch(/^Property binding: sets the `indeterminate` property \(it has no attribute/)
  expect(doc('my-chart', '[title]')).toMatch(/^Property binding: an object or a function sets the `title` property; any other value sets the `title` attribute/)
  expect(doc('div', '[indeterminate]')).toBeUndefined()
})

test('static ARIA attributes and role offer the values ARIA allows, besides the HTML data\'s', () => {
  const all = (attr: string) => [...getDefaultHTMLDataProvider().provideValues('div', attr), ...provider.provideValues('div', attr)].map((v) => v.name)
  expect(all('role')).toEqual(expect.arrayContaining(ROLES))
  const html = new Set(getDefaultHTMLDataProvider().provideValues('div', 'role').map((v) => v.name))
  expect(provider.provideValues('div', 'role').filter((v) => html.has(v.name))).toEqual([]) // none twice
  expect(all('aria-hidden')).toEqual(['true', 'false', 'undefined'])
  expect(all('aria-live')).toEqual(['off', 'polite', 'assertive'])
  expect(provider.provideValues('div', 'aria-label')).toEqual([])
})

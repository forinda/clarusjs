// #1888: a component's passed attributes are the parent's object's own keys: a key some other code added to
// Object.prototype never becomes an attribute on every component's root, and an event handler is never one.
import { afterEach, expect, test } from 'vitest'
import { passed, shipAttrs } from '../../src/runtime/attrs.ts'
import { passedHtml } from '../../src/runtime/html.ts'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const proto = Object.prototype as Record<string, unknown>
afterEach(() => { for (const k of ['hidden', 'onmouseover', 'data-x', 'ghost']) delete proto[k] })
const pollute = () => Object.assign(proto, { hidden: true, onmouseover: 'alert(1)', 'data-x': 'inherited', ghost: 'x' })

test('passed(), shipAttrs() and passedHtml() read own keys only', () => {
  pollute()
  expect(passed({ id: 'a' }, [], true)).toEqual({ id: 'a' })
  expect(passed({ id: 'a' }, [])).toEqual({ id: 'a' })
  expect(shipAttrs({ id: 'a' }, '*')).toEqual({ __cl_attrs: { id: 'a' } })
  expect(passedHtml({ id: 'a' }, [])).toBe(' id="a"')
})

test('passedHtml() never writes an event handler, even an own key', () => {
  expect(passedHtml({ onclick: 'alert(1)', ONLOAD: 'x', title: 't' }, [])).toBe(' title="t"')
})

test("a component's slots check reads the slots passed, not inherited keys", async () => {
  const { code } = compile('<div><slot /></div>\n', { file: 'card.tscl', target: 'server' })
  const mod = await importCode(code, 'own-keys-slots')
  pollute()
  expect(await mod.render({}, { default: () => 'x' })).toContain('x')
})

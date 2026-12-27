// @vitest-environment happy-dom
// #1872 review: clarusjs/testing's edges. A component with no island of its own, odd event names, a failing island,
// and text that only reads like markup.
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, strip } from 'clarusjs/testing'
import * as counter from './counter.tscl?render'
import * as greeting from './greeting.tscl?render'

afterEach(cleanup)

test('a component with no island: island is null, even with one inside; rerender() puts its new markup in', async () => {
  const g = await render(greeting, { props: { name: 'Ada' } })
  expect(g.island).toBeNull()
  await g.rerender({ name: 'Grace' })
  expect(g.container.textContent).toContain('Hello, Grace')
  const wrapper = { render: async () => `<section>${await counter.render({ start: 1 })}</section>` }
  const w = await render(wrapper)
  expect(w.island).toBeNull()
  expect(w.container.querySelector('cl-island[data-cl-ready]')).not.toBeNull() // the counter inside still attached
})

test('events and models named like Object properties are recorded', async () => {
  const c = await render(counter)
  const send = (type: string, name: string, value: unknown) =>
    c.container.firstElementChild!.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: { name, value } }))
  send('cl:event', 'toString', 1)
  send('cl:model', 'constructor', 2)
  expect(c.emitted()).toEqual({ toString: [1] })
  expect(c.models()).toEqual({ constructor: [2] })
})

test('render() rejects when an island does not attach', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = { render: () => '<cl-island c="gone" src="/no-such-island.js" p="{}"><p>x</p></cl-island>' }
  await expect(render(broken)).rejects.toThrow('island "gone" did not attach')
  error.mockRestore()
})

test('strip() leaves text that reads like an attribute', () => {
  expect(strip('<p data-cl-e="0" class="cl-c-ab x">Keep data-cl-note="x" and cl-c-a</p>')).toBe('<p class="x">Keep data-cl-note="x" and cl-c-a</p>')
})

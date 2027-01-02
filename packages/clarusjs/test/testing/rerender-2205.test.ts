// @vitest-environment happy-dom
// #2205: rerender() with nothing attached (attach: false) puts the new markup in, the island included, and takes new
// slots as render() does.
import { afterEach, expect, test } from 'vitest'
import { cleanup, render } from '../../src/testing.ts'

afterEach(cleanup)

const island = {
  render: (p: { value?: number } = {}, slots: { default?: string } = {}) => `<cl-island c="x" src="/x.js"><p>${p.value}</p>${slots.default ?? ''}</cl-island>`,
}

test('rerender() after attach: false shows the new props, and island is the new one', async () => {
  const r = await render(island as never, { props: { value: 1 }, attach: false })
  const before = r.island
  await r.rerender({ value: 2 })
  expect(r.container.textContent).toBe('2')
  expect(r.island).not.toBe(before)
  expect(r.island?.isConnected).toBe(true)
})

test('rerender() takes slots, and keeps the old ones when given none', async () => {
  const r = await render(island as never, { props: { value: 1 }, slots: { default: '<i>a</i>' }, attach: false })
  await r.rerender({ value: 2 })
  expect(r.container.innerHTML).toContain('<i>a</i>')
  await r.rerender({ value: 3 }, { default: '<b>b</b>' })
  expect(r.container.textContent).toBe('3b')
})

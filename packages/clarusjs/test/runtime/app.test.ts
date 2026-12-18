// The browser app (experimental): values plugins provide to the browser, each made on first read and kept.
import { expect, test } from 'vitest'
import { fillApp } from '../../src/runtime/app.ts'

test('fillApp: each value is made on first read, once, with the env', () => {
  const app: Record<string, unknown> = {}
  let made = 0
  fillApp(app, [['clarusjs-fb', { fb: ({ env }: { env: Record<string, string> }) => ({ key: env.VITE_FB, n: ++made }) }]], { VITE_FB: 'k' })
  expect(made).toBe(0)
  expect(app.fb).toEqual({ key: 'k', n: 1 })
  expect(app.fb).toBe(app.fb)
  expect(made).toBe(1)
})

test('fillApp: two plugins providing one key is an error naming both', () => {
  expect(() => fillApp({}, [['clarusjs-a', { x: () => 1 }], ['clarusjs-b', { x: () => 2 }]], {}))
    .toThrow('clarusjs: clarusjs-a and clarusjs-b both provide app.x')
})

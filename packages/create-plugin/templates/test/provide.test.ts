// @file-kind provide
// What it provides: each maker's value, and the types an app sees (checked by npm run typecheck).
import type { App, Locals } from 'clarusjs/server'
import type { App as BrowserApp } from 'clarusjs/runtime'
import { expect, expectTypeOf, test } from 'vitest'
import server from '../src/server.ts'
import request from '../src/request.ts'
import browser from '../src/browser.ts' // each maker module declares its value's type

test('each maker makes its value', () => {
  expect(server.__ID__({ env: {}, mode: 'production' })).toEqual({ greeting: 'hello' })
  expect(request.__ID__({ request: new Request('http://x.test/a'), cookies: {} as never, app: {} as App, env: {} })).toEqual({ path: '/a' })
  expect(browser.__ID__({ env: { MODE: 'development', BASE_URL: '/', DEV: true, PROD: false, SSR: false } })).toEqual({ mode: 'development' })
})

test('apps see the values typed', () => {
  expectTypeOf<App['__ID__']>().toEqualTypeOf<{ greeting: string }>()
  expectTypeOf<Locals['__ID__']>().toEqualTypeOf<{ path: string }>()
  expectTypeOf<BrowserApp['__ID__']>().toEqualTypeOf<{ mode: string }>()
})

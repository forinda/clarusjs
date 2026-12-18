// What it provides: each maker's value, and the types an app sees (checked by npm run typecheck).
import type { App, Locals } from 'clarusjs/server'
import type { App as BrowserApp } from 'clarusjs/runtime'
import { expect, expectTypeOf, test } from 'vitest'
import server from '../src/server.ts'
import request from '../src/request.ts'
import '../src/browser.ts' // each maker module declares its value's type
import type { Note, Store } from '../src/store.ts'

test('the store keeps NOTES_LIMIT notes, newest last', () => {
  const notes = server.notes({ env: { NOTES_LIMIT: 2 }, mode: 'production' })
  for (const text of ['a', 'b', 'c']) notes.add(text, 'ann')
  expect(notes.list().map((n) => n.text)).toEqual(['b', 'c'])
})

test("a request sees the visitor's own notes", () => {
  const app = { notes: server.notes({ env: { NOTES_LIMIT: 5 }, mode: 'production' }) } as App
  app.notes.add('mine', 'ann')
  app.notes.add('theirs', 'bob')
  const cookies = { get: (name: string) => (name === 'visitor' ? 'ann' : undefined) } as never
  const locals = request.notes({ request: new Request('http://x.test/'), cookies, app, env: {} })
  expect(locals.visitor).toBe('ann')
  expect(locals.mine().map((n) => n.text)).toEqual(['mine'])
})

test('apps see the values typed', () => {
  expectTypeOf<App['notes']>().toEqualTypeOf<Store>()
  expectTypeOf<Locals['notes']['mine']>().returns.toEqualTypeOf<Note[]>()
  expectTypeOf<BrowserApp['notes']['add']>().returns.resolves.toEqualTypeOf<Note>()
})

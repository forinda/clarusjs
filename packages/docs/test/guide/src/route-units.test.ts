// Call a page's load() or an endpoint as the server does, without a build: the modules are this test's own imports,
// so vi.mock() reaches what they import.
import { expect, test } from 'vitest'
import { callEndpoint, callLoad } from 'clarusjs/testing'
import * as account from './pages/account.load.ts'
import * as notes from './pages/api/notes.ts'

test('load() with the visitor\'s cookie', async () => {
  const { data, status } = await callLoad(account, { route: '/account', cookies: { user: 'Ada' } })
  expect(status).toBe(200)
  expect(data).toEqual({ name: 'Ada' })
})

test('load() redirects: data is undefined, the response says where', async () => {
  const { data, response } = await callLoad(account, { route: '/account' })
  expect(data).toBe(undefined)
  expect(response.headers.get('location')).toBe('/login')
})

test('an endpoint, with a JSON body', async () => {
  const res = await callEndpoint(notes, { route: '/api/notes', method: 'POST', body: { text: 'Milk' } })
  expect(res.status).toBe(201)
  expect(await res.json()).toEqual({ text: 'Milk' })
})

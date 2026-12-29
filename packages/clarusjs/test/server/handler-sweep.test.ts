// The second audit sweep's handler findings (#2071), one test or more per issue.
import { expect, test, vi } from 'vitest'
import { createHandler, error, redirect } from '../../src/server/handler.ts'
import { eventStream } from '../../src/server/event-stream.ts'

const page = (html: string) => async () => ({ render: () => html })

test('#1999 handleError hears every request that fails, even when two fail with the same error object (a rejected shared promise)', async () => {
  const handleError = vi.fn()
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const db = Promise.reject(new Error('db unreachable'))
  db.catch(() => {})
  const h = createHandler(
    { '/src/pages/a.tscl': page('<p>a</p>') },
    { modes: { '/a': 'server' }, data: { '/src/pages/a.load.ts': async () => ({ load: async () => { await db; return {} } }) as never }, hooks: { handleError } },
  )
  expect((await h.fetch(new Request('https://x.test/a'))).status).toBe(500)
  expect((await h.fetch(new Request('https://x.test/a?second'))).status).toBe(500)
  err.mockRestore()
  expect(handleError.mock.calls.map(([c]) => new URL(c.request.url).search)).toEqual(['', '?second'])
})

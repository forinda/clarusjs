// #1966: a layout's path is one convention on every answer: the full page, its fragment, the client router
// (test/runtime/router.test.ts): the page's path without a trailing slash (but '/').
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

test('#1966: /x/ and /x render the page with path /x, as its fragment does', async () => {
  const seen: string[] = []
  const page = { render: (_p: unknown, _s: unknown, o?: { route: { path: string } }) => (seen.push(o!.route.path), '<!doctype html><html><head><title>x</title></head><body><main data-cl-swap><p>x</p></main></body></html>') }
  const h = createHandler({ '/src/pages/x.tscl': async () => page }, { modes: { '/x': 'server' }, fragments: true } as never)
  for (const path of ['/x/', '/x', '/x/index.frag.html']) await h.fetch(new Request(`https://s.test${path}`))
  expect(seen).toEqual(['/x', '/x', '/x'])
})

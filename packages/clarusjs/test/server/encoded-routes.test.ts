// #1938: a page whose file name has non-ASCII characters or a space answers at its encoded address, as a browser asks.
import { expect, test } from 'vitest'
import { createHandler, routeRegex } from '../../src/server/handler.ts'

const page = (name: string) => async () => ({ render: () => `<p>${name}</p>` })

test('a literal segment matches as itself or percent-encoded, hex in either case', async () => {
  const site = createHandler({ '/src/pages/café.tscl': page('cafe'), '/src/pages/a b/[id].tscl': page('ab'), '/src/pages/x.y.tscl': page('xy') }, { loaderUrl: '/l.js' })
  for (const [path, want] of [['/caf%C3%A9', 'cafe'], ['/caf%c3%a9', 'cafe'], ['/a%20b/7', 'ab'], ['/x.y', 'xy']] as const) {
    const res = await site.fetch(new Request(`http://x${path}`))
    expect([path, res.status, (await res.text()).includes(`<p>${want}</p>`)]).toEqual([path, 200, true])
  }
  expect((await site.fetch(new Request('http://x/cafe'))).status).toBe(404)
  expect((await site.fetch(new Request('http://x/xzy'))).status).toBe(404) // the dot is literal
  expect(routeRegex('/café').test('/café')).toBe(true)
})

test('an escape the URL parser would not write (%40 for @, %2B for +) names no page: a host rule on the path as sent sees one path', async () => {
  const site = createHandler({ '/src/pages/@ada.tscl': page('ada'), '/src/pages/a+b.tscl': page('ab') }, { loaderUrl: '/l.js' })
  expect((await site.fetch(new Request('http://x/@ada'))).status).toBe(200)
  expect((await site.fetch(new Request('http://x/a+b'))).status).toBe(200)
  expect((await site.fetch(new Request('http://x/%40ada'))).status).toBe(404)
  expect((await site.fetch(new Request('http://x/a%2Bb'))).status).toBe(404)
})

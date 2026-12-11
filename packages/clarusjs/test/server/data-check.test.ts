// What a page sends to the browser is readable there: the server warns, once, about private-looking keys and large
// payloads in islands' props and state and in client-route data.
import { afterEach, expect, test, vi } from 'vitest'
import { island } from '../../src/runtime/server.ts'
import { checkData, checkPage } from '../../src/server/data-check.ts'

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
afterEach(() => warn.mockClear())

test('a private-looking key in island props or state is named by route, island and path, once per route', () => {
  const html = island('profile', '/p.js', { user: { name: 'Ada', passwordHash: 'x' }, csrfToken: 't' }, '<p>Ada</p>', { apiKey: 'k' })
  checkPage('/account', html)
  checkPage('/account', html) // the same route: looked at once
  expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
    expect.stringContaining('/account <profile> props: user.passwordHash looks private'),
    expect.stringContaining('/account <profile> state: apiKey looks private'),
  ])
})

test('ordinary names stay quiet; a large payload is reported by its size', () => {
  checkPage('/list', island('list', '/l.js', { name: 'Ada', token: 'csrf', apiKeyLabel: 'shown' }, ''))
  expect(warn).not.toHaveBeenCalled()
  const rows = Array.from({ length: 2000 }, (_, i) => ({ id: i, text: 'x'.repeat(20) }))
  checkData('/table data', { rows }, JSON.stringify({ rows }))
  expect(String(warn.mock.calls[0]![0])).toMatch(/\/table data: \d+ KB of data is sent/)
})

test('#1125: content before <html> (a layout wrapping a full-document layout) is warned about once per route', () => {
  const html = '<!doctype html><div class="cl-c-1"><header>h</header><main><html lang="en"><head><link rel="stylesheet" href="/a.css"></head><body>x</body></html></main></div>'
  checkPage('/wrapped', html)
  checkPage('/wrapped', html)
  expect(warn).toHaveBeenCalledTimes(1)
  expect(String(warn.mock.calls[0]![0])).toMatch(/^\[clarusjs\] \/wrapped: content before <html>.*https:\/\/clarusjs\.com\/guide\/layouts/)
})

test('#1125: a doctype, comments, whitespace and <cl-head> before <html> are fine, as is a page without <html>', () => {
  checkPage('/doc', '<!DOCTYPE html>\n<!-- note -->\n<cl-head><title>t</title></cl-head><html><head></head><body><p>x</p></body></html>')
  checkPage('/fragment', '<p>no document</p><!-- <html> -->')
  expect(warn).not.toHaveBeenCalled()
})

// The once-per-site flag is module state: each #849 case gets a fresh module, so a quiet case can't pass just because
// an earlier one already warned (#1346 review).
const fresh = async () => { vi.resetModules(); return (await import('../../src/server/data-check.ts')).checkPage }
const said = () => warn.mock.calls.map((c) => String(c[0]))

test('#849: with fragments on, aria-current outside the swap region (it keeps the first page\'s value) is said once', async () => {
  const check = await fresh()
  const page = (route: string) => `<!doctype html><html><body><header><nav><a href="/a" aria-current="page">A</a><a href="/b">B</a></nav></header><main data-cl-swap><div><p>${route}</p></div></main></body></html>`
  check('/s/a', page('/s/a'), { fragments: true })
  check('/s/b', page('/s/b'), { fragments: true }) // one warning for the site, not one per page
  expect(said()).toEqual([
    expect.stringMatching(/^\[clarusjs\] \/s\/a: aria-current outside the page's data-cl-swap region keeps the first page's value after a client navigation.*https:\/\/clarusjs\.com\/guide\/fragment-navigation/),
  ])
})

for (const [name, html, fragments] of [
  ['without fragments', '<html><body><a aria-current="page" href="/">x</a><main data-cl-swap>y</main></body></html>', false],
  ['inside the region', '<html><body><main data-cl-swap><a aria-current="page" href="/">x</a><main>nested</main></main></body></html>', true],
  ['without a region (the whole body swaps)', '<html><body><a aria-current="page" href="/">x</a><main>y</main></body></html>', true],
  // #1346 review: a commented-out link, and the attribute's name as text in another attribute or a script
  ['for a commented-out link', '<html><body><!-- <a aria-current="page">old</a> --><main data-cl-swap>y</main></body></html>', true],
  ['for the name in a value or a script', '<html><body><a title=" aria-current=x">x</a><script>let s = \'<a aria-current="page">\'</script><main data-cl-swap>y</main></body></html>', true],
] as const) {
  test(`#849: quiet ${name}`, async () => {
    const check = await fresh()
    check('/q', html, { fragments })
    expect(warn).not.toHaveBeenCalled()
  })
}

// #1346 review: the region as toFragment finds it: a '>' in a quoted attribute, data-cl-swap only as an attribute
test('#849: the region is found as the fragment swap finds it', async () => {
  const check = await fresh()
  check('/r/1', '<html><body><a aria-current="page" href="/">x</a><main title=">" data-cl-swap>y</main></body></html>', { fragments: true })
  expect(said()).toEqual([expect.stringContaining('/r/1: aria-current outside')])
  const again = await fresh()
  warn.mockClear()
  // "data-cl-swap" in a title isn't the marker: no region, the whole body swaps, nothing to say
  again('/r/2', '<html><body><a aria-current="page" href="/">x</a><p title="see data-cl-swap">y</p></body></html>', { fragments: true })
  expect(warn).not.toHaveBeenCalled()
})

// #1346 review: a client route's navigation replaces the whole body (the router), so its region doesn't matter
test('#849: quiet for a client route, said for a server route, with fragments on', async () => {
  vi.resetModules()
  const { createHandler } = await import('../../src/server/handler.ts')
  const page = '<!doctype html><html><head><title>t</title></head><body><a aria-current="page" href="/">x</a><main data-cl-swap>y</main></body></html>'
  const h = createHandler({
    '/src/pages/c.tscl': async () => ({ render: () => page }),
    '/src/pages/s.tscl': async () => ({ render: () => page }),
  }, { fragments: true, modes: { '/c': 'client', '/s': 'server' } })
  await h.fetch(new Request('http://x/c'))
  expect(said().filter((w) => w.includes('aria-current'))).toEqual([])
  await h.fetch(new Request('http://x/s'))
  expect(said().filter((w) => w.includes('aria-current'))).toEqual([expect.stringContaining('/s: aria-current outside')])
})

// #1346 review: tag-shaped text inside attribute values is neither raw-text start nor a closing tag
test('#849: a <textarea> inside a title doesn\'t hide the link after it', async () => {
  const check = await fresh()
  check('/t/1', '<html><body><div title="<textarea>">note</div><a aria-current="page">A</a><textarea></textarea><main data-cl-swap>x</main></body></html>', { fragments: true })
  expect(said()).toEqual([expect.stringContaining('/t/1: aria-current outside')])
})
test('#849: a </main> inside the region\'s title doesn\'t end it', async () => {
  const check = await fresh()
  check('/t/2', '<html><body><main data-cl-swap title="</main>"><a aria-current="page">A</a></main></body></html>', { fragments: true })
  expect(warn).not.toHaveBeenCalled()
})

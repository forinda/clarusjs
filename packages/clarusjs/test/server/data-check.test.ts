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

test('#849: with fragments on, aria-current outside the swap region (it keeps the first page\'s value) is said once', () => {
  const page = (route: string) => `<!doctype html><html><body><header><nav><a href="/a" aria-current="page">A</a><a href="/b">B</a></nav></header><main data-cl-swap><div><p>${route}</p></div></main></body></html>`
  checkPage('/s/a', page('/s/a'), { fragments: true })
  checkPage('/s/b', page('/s/b'), { fragments: true }) // one warning for the site, not one per page
  expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
    expect.stringMatching(/^\[clarusjs\] \/s\/a: aria-current outside the page's data-cl-swap region keeps the first page's value after a client navigation.*https:\/\/clarusjs\.com\/guide\/fragment-navigation/),
  ])
})

test('#849: quiet without fragments, inside the region, or without a region (the whole body swaps)', () => {
  checkPage('/q/1', '<html><body><a aria-current="page" href="/">x</a><main data-cl-swap>y</main></body></html>')
  checkPage('/q/2', '<html><body><main data-cl-swap><a aria-current="page" href="/">x</a><main>nested</main></main></body></html>', { fragments: true })
  checkPage('/q/3', '<html><body><a aria-current="page" href="/">x</a><main>y</main></body></html>', { fragments: true })
  expect(warn).not.toHaveBeenCalled()
})

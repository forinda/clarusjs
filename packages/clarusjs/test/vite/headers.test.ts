// #869: _headers rules all apply, and a header several matching patterns set is joined (as Netlify and Cloudflare
// join it). For Cache-Control that's a contradiction ("immutable, no-cache"): the build names each such pair.
import { expect, test } from 'vitest'
import { headerConflicts } from '../../src/vite/headers.ts'

test('a site-wide Cache-Control joins the hashed assets\' immutable one: said, with what /assets/ files get', () => {
  expect(headerConflicts({ '/*': { 'Cache-Control': 'no-cache' } }, 'assets')).toEqual([
    "clarusjs: headers: Cache-Control from '/assets/*' (built in) and '/*' both apply to /assets/x, which gets 'public, max-age=31536000, immutable, no-cache': scope the rule to paths that aren't /assets/",
  ])
})

test('a sub-path opting out joins rather than replacing; header names are matched in any case', () => {
  expect(headerConflicts({ '/*': { 'cache-control': 'public, max-age=600' }, '/account/*': { 'Cache-Control': 'private, no-store' } }, 'assets')).toEqual([
    expect.stringContaining("Cache-Control from '/assets/*' (built in) and '/*'"),
    expect.stringContaining("Cache-Control from '/*' and '/account/*' both apply to /account/x, which gets 'public, max-age=600, private, no-store'"),
  ])
})

test('patterns that never meet, and other headers, are quiet', () => {
  expect(headerConflicts({ '/blog/*': { 'Cache-Control': 'public, max-age=60' }, '/account/*': { 'Cache-Control': 'private' }, '/*': { 'X-Frame-Options': 'DENY' } }, 'assets')).toEqual([])
  // a :name segment covers a literal one
  expect(headerConflicts({ '/:lang/*': { 'Cache-Control': 'max-age=60' }, '/en/*': { 'Cache-Control': 'max-age=1' } }, 'assets')).toEqual([
    expect.stringContaining("'/assets/*' (built in) and '/:lang/*' both apply to /assets/x"),
    expect.stringContaining("'/:lang/*' and '/en/*' both apply to /en/x, which gets 'max-age=60, max-age=1'"),
  ])
  // ponytail: two patterns that only cross (neither's sample path is the other's) go unsaid
  expect(headerConflicts({ '/:lang/docs/*': { 'Cache-Control': 'max-age=60' }, '/en/*': { 'Cache-Control': 'max-age=1' } }, 'assets')).toEqual([])
})

// #1346 review: the value shown is what the path really gets, every matching rule joined, not only the pair's
test('the value shown joins every rule that matches the path', () => {
  expect(headerConflicts({ '/*': { 'Cache-Control': 'no-cache' }, '/assets/:file': { 'Cache-Control': 'no-store' } }, 'assets')).toContainEqual(
    expect.stringContaining("'/assets/*' (built in) and '/*' both apply to /assets/x, which gets 'public, max-age=31536000, immutable, no-cache, no-store'"),
  )
})

test("a rule for a page's exact path covers its <path>.html copy too, which a static host may serve as it is", async () => {
  const { mkdtempSync, readFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { writeHeaders, parseHeaders, headersFor } = await import('../../src/vite/headers.ts')
  const out = mkdtempSync(join(tmpdir(), 'clarus-headers-'))
  writeHeaders(out, { '/admin': { 'X-Frame-Options': 'DENY' }, '/:lang/docs': { 'X-A': '1' }, '/admin/*': { 'X-B': '1' }, '/users/': { 'X-E': '1' }, '/docs/v1.2': { 'X-F': '1' } }, '', 'assets')
  const rules = parseHeaders(readFileSync(join(out, '_headers'), 'utf8'))
  expect(headersFor(rules, '/admin.html').get('x-frame-options')).toBe('DENY')
  expect(headersFor(rules, '/en/docs.html').get('x-a')).toBe('1')
  writeHeaders(out, { '/blog/:slug': { 'X-D': '1' } }, '', 'assets')
  expect(headersFor(parseHeaders(readFileSync(join(out, '_headers'), 'utf8')), '/blog/hello.html').get('x-d')).toBe('1') // a placeholder covers it already
  expect(headersFor(rules, '/admin/users.html').get('x-b')).toBe('1') // a wildcard covers its copies already
  expect(headersFor(rules, '/users.html').get('x-e')).toBe('1') // written with its slash
  expect(headersFor(rules, '/docs/v1.2.html').get('x-f')).toBe('1') // a dot in the page's name
  expect(readFileSync(join(out, '_headers'), 'utf8')).not.toContain('/admin/*.html')
})

test('#1857 review: public/_headers rules cover the copies too, and a page whose path ends in .html gets its copy rule', async () => {
  const { mkdtempSync, readFileSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { writeHeaders, parseHeaders, headersFor } = await import('../../src/vite/headers.ts')
  const out = mkdtempSync(join(tmpdir(), 'clarus-headers-'))
  writeFileSync(join(out, '_headers'), '# mine\n/docs/admin\n  X-Robots-Tag: noindex\n/docs/old/*\n  X-A: 1\n')
  writeHeaders(out, { '/report.html': { 'X-Robots-Tag': 'noindex' } }, '/docs', 'assets')
  const text = readFileSync(join(out, '_headers'), 'utf8')
  const rules = parseHeaders(text)
  expect(headersFor(rules, '/docs/admin.html').get('x-robots-tag')).toBe('noindex') // public/_headers', its base kept
  expect(headersFor(rules, '/docs/report.html.html').get('x-robots-tag')).toBe('noindex') // the page /report.html's copy
  expect(text).not.toContain('/docs/old/*.html')
})

test('#1857 review: a rebuild into a kept output folder writes _headers afresh, never on top of the last build\'s', async () => {
  const { mkdtempSync, readFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { writeHeaders } = await import('../../src/vite/headers.ts')
  const out = mkdtempSync(join(tmpdir(), 'clarus-headers-'))
  writeHeaders(out, { '/about': { 'X-A': '1' } }, '', 'assets', false)
  const first = readFileSync(join(out, '_headers'), 'utf8')
  writeHeaders(out, { '/about': { 'X-A': '1' } }, '', 'assets', false) // the _headers there is the last build's
  expect(readFileSync(join(out, '_headers'), 'utf8')).toBe(first)
})

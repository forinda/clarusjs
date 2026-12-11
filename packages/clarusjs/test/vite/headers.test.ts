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

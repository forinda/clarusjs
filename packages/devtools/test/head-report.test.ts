// @vitest-environment happy-dom
// The Head and SEO tab: what the page's <head> says, as search engines and social cards read it.
import { expect, test } from 'vitest'
import { readHead } from '../src/head-report.ts'

const doc = (head: string, lang = 'en') => {
  const d = document.implementation.createHTMLDocument('')
  d.documentElement.lang = lang
  d.head.innerHTML = head
  return d
}
const row = (report: ReturnType<typeof readHead>, tag: string) => report.rows.find((r) => r.tag === tag)

test('a complete head: every row ok, and the previews use its tags', () => {
  const report = readHead(doc(`<title>Hello world · My blog</title><meta name="description" content="The first post.">
<link rel="canonical" href="https://example.com/blog/hello-world"><meta property="og:image" content="https://example.com/og.png">
<meta property="og:title" content="Hello world"><meta property="og:site_name" content="My blog">
<script type="application/ld+json">{"@type":"BlogPosting"}</script>`), 'https://example.com/blog/hello-world')
  expect(report.rows.map((r) => r.tag)).toEqual(['Title', 'Description', 'Canonical', 'og:image', 'og:title', 'lang', 'robots', 'JSON-LD'])
  expect(report.rows.every((r) => r.ok)).toBe(true)
  expect(row(report, 'Title')).toMatchObject({ value: 'Hello world · My blog', note: '21 chars' })
  expect(row(report, 'robots')).toMatchObject({ value: 'index, follow', note: 'not set: the default' })
  expect(row(report, 'JSON-LD')).toMatchObject({ value: 'BlogPosting', note: '1 block' })
  expect([report.missing, report.fallback]).toEqual([0, 0])
  expect(report.search).toEqual({ site: 'My blog', crumbs: 'example.com › blog › hello-world', title: 'Hello world · My blog', description: 'The first post.' })
  expect(report.card).toEqual({ image: 'https://example.com/og.png', imageHost: '', title: 'Hello world', description: 'The first post.', host: 'example.com' })
})

test('what is missing, what falls back, and a title too long for a search result', () => {
  const long = 'A title long enough that a search result cuts it off before the end'
  const report = readHead(doc(`<title>${long}</title><meta property="og:image" content="/og.png">`, ''), 'http://localhost:5173/')
  expect(row(report, 'Title')).toMatchObject({ ok: false, note: `${long.length} chars: search results show about 60` })
  expect(row(report, 'Description')).toMatchObject({ ok: false, value: 'Missing' })
  expect(row(report, 'Canonical')).toMatchObject({ ok: false, value: 'Missing' })
  expect(row(report, 'og:title')).toMatchObject({ ok: false, value: 'Falls back to the title' })
  expect(row(report, 'lang')).toMatchObject({ ok: false, value: 'Missing' })
  expect(row(report, 'JSON-LD')).toMatchObject({ ok: true, value: 'None' })
  // A relative og:image: social sites can't load it
  expect(row(report, 'og:image')).toMatchObject({ ok: false, note: 'relative: social sites need a full URL' })
  expect([report.missing, report.fallback]).toEqual([3, 1])
  expect(report.search.description).toBe('No description: search engines pick text from the page.')
  expect(report.search.site).toBe('') // no og:site_name: the crumbs already start with the host
  expect(report.card).toMatchObject({ image: 'http://localhost:5173/og.png', title: long, description: '' })
})

test('a malformed og:image: that row is flagged and the rest of the report stays (review)', () => {
  const report = readHead(doc(`<title>Hi</title><meta property="og:image" content="https://">`), 'http://localhost:5173/')
  expect(row(report, 'og:image')).toMatchObject({ ok: false, value: 'https://', note: 'not a valid URL' })
  expect(row(report, 'Title')).toMatchObject({ ok: true, value: 'Hi' })
  expect(report.card.image).toBe('')
})

test('an og:image on another origin: the card names that host, so the panel loads it only when asked (review)', () => {
  const at = 'http://localhost:5173/'
  expect(readHead(doc(`<meta property="og:image" content="https://cdn.example.com/og.png">`), at).card)
    .toMatchObject({ image: 'https://cdn.example.com/og.png', imageHost: 'cdn.example.com' })
  expect(readHead(doc(`<meta property="og:image" content="/og.png">`), at).card).toMatchObject({ image: 'http://localhost:5173/og.png', imageHost: '' })
})

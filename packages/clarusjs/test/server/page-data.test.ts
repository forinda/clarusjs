// #837 P1: a page's islands share one data block. A large prop or state value goes once into the page table
// (<script type="application/json" id="cl-data">), and each island's p and s refer to it; small ones stay inline.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { island } from '../../src/runtime/server.ts'
import { parse, table } from '../../src/runtime/serialize.ts'

const rows = Array.from({ length: 40 }, (_, i) => ({ id: i, name: `Row number ${i}`, done: i % 2 === 0 }))
const site = createHandler({
  '/src/pages/index.tscl': async () => ({
    render: () => `<main>${island('list', '/l.js', { rows, title: 'Tasks' }, '<ul></ul>', { items: rows })}${island('count', '/c.js', { rows }, '<b>40</b>')}${island('small', '/s.js', { tags: ['a', 'b'] }, '<i></i>')}</main>`,
  }),
  '/src/pages/plain.tscl': async () => ({ render: () => `<main>${island('small', '/s.js', { tags: ['a'] }, '<i></i>')}</main>` }),
  '/src/pages/region.tscl': async () => ({ render: () => `<header>h</header><main data-cl-swap>${island('count', '/c.js', { rows }, '<b></b>')}</main><footer>f</footer>` }),
}, { modes: { '/': 'server', '/plain': 'server', '/region': 'server' }, fragments: true })
const get = async (path: string) => (await site.fetch(new Request(`https://x.test${path}`))).text()
const attr = (html: string, c: string, name: string) => new RegExp(`<cl-island c="${c}"[^>]*? ${name}="([^"]*)"`).exec(html)![1]!.replaceAll('&quot;', '"').replaceAll('&amp;', '&')
const block = (html: string) => /<script type="application\/json" id="cl-data">([\s\S]*?)<\/script>/.exec(html)?.[1]

test('#837 P1: one copy of a large value, shared by two islands and by a prop and its state; small values inline', async () => {
  const html = await get('/')
  const data = JSON.parse(block(html)!) as { t: unknown[] }
  expect(data.t).toHaveLength(1)
  expect(html.split('Row number 39').length - 1).toBe(1) // once in the page: the table
  table(data.t)
  expect(parse(attr(html, 'list', 'p'))).toEqual({ rows, title: 'Tasks' })
  expect(parse(attr(html, 'list', 's'))).toEqual({ items: rows })
  expect(parse(attr(html, 'count', 'p'))).toEqual({ rows })
  expect(attr(html, 'small', 'p')).toBe('{"tags":["a","b"]}')
  expect(html.indexOf('id="cl-data"')).toBeLessThan(html.lastIndexOf('</body>'))
  table([])
})

test('#837 P1: a page whose islands get only small values has no block', async () => {
  expect(block(await get('/plain'))).toBeUndefined()
})

test('#837 P1: the block sits at the end of the swap region, in the page and its fragment', async () => {
  const [page, frag] = await Promise.all([get('/region'), get('/region/index.frag.html')])
  for (const html of [page, frag]) expect(html).toMatch(/<script type="application\/json" id="cl-data">[^<]*<\/script><\/main>/)
})

test('#837 P1: text in the data cannot end the script', async () => {
  const evil = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => island('x', '/x.js', { rows: Array.from({ length: 60 }, () => '</script><script>alert(1)</script>') }, '') }),
  }, { modes: { '/': 'server' } })
  const html = await (await evil.fetch(new Request('https://x.test/'))).text()
  expect(html).not.toContain('</script><script>alert(1)')
  expect((JSON.parse(block(html)!) as { t: string[][] }).t[0]![0]).toBe('</script><script>alert(1)</script>')
})

test('#837 P1: private-looking keys in a value moved to the table are still warned about', async () => {
  const { vi } = await import('vitest')
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const users = Array.from({ length: 30 }, (_, i) => ({ id: i, name: `User ${i}`, passwordHash: 'x'.repeat(10) }))
    // its own route: a route's page is looked at once
    const h = createHandler({ '/src/pages/secret.tscl': async () => ({ render: () => island('users', '/u.js', { users }, '') }) }, { modes: { '/secret': 'server' } })
    const html = await (await h.fetch(new Request('https://x.test/secret'))).text()
    expect(html).toContain('id="cl-data"')
    expect(warn.mock.calls.map((c) => String(c[0])).some((m) => m.includes('users.0.passwordHash looks private'))).toBe(true)
  } finally { warn.mockRestore() }
})

test('review: the block goes inside the region when the region is the last element of the body', async () => {
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => `<html><head><title>t</title></head><body><main data-cl-swap>${island('count', '/c.js', { rows }, '<b></b>')}</main></body></html>` }),
  }, { modes: { '/': 'server' }, fragments: true })
  const [page, frag] = await Promise.all(['/', '/index.frag.html'].map(async (p) => (await h.fetch(new Request(`https://x.test${p}`))).text()))
  for (const html of [page!, frag!]) expect(html).toMatch(/<\/script><\/main>/)
})

test('review: an object changed after one island was given it is a new entry for the next; the first keeps what it got', async () => {
  const list = Array.from({ length: 40 }, (_, i) => ({ id: i, name: `Changing row ${i}` }))
  const h = createHandler({
    '/src/pages/changed.tscl': async () => ({
      render: () => {
        const first = island('a', '/a.js', { list }, '')
        list.push({ id: 40, name: 'Added later' })
        const store = { picked: list }
        return `<main>${first}${island('b', '/b.js', { list }, '')}${island('c', '/c.js', store, '')}</main>`
      },
    }),
  }, { modes: { '/changed': 'server' } })
  const html = await (await h.fetch(new Request('https://x.test/changed'))).text()
  const data = JSON.parse(block(html)!) as { t: unknown[] }
  table(data.t)
  expect((parse(attr(html, 'a', 'p')) as { list: unknown[] }).list).toHaveLength(40)
  expect((parse(attr(html, 'b', 'p')) as { list: unknown[] }).list).toHaveLength(41)
  expect((parse(attr(html, 'c', 'p')) as { picked: unknown[] }).picked).toHaveLength(41)
  expect(data.t).toHaveLength(2)
  table([])
})

// #836 P2: a store made with a key is sent: the server renders the request's value (shared() renders `initial`, which
// is that value for a keyed store), writes it to the page data block, and the browser's state() starts from it.
import { expect, test, vi } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { state } from '../../src/runtime/signals.ts'
import { island } from '../../src/runtime/server.ts'
import { parse } from '../../src/runtime/serialize.ts'

const cart = state<string[]>([], { key: 'sent-cart' })
const plain = state<string[]>([])
const block = (html: string) => /<script type="application\/json" id="cl-data">([\s\S]*?)<\/script>/.exec(html)?.[1]

test("#836 P2: a keyed store renders and sends the request's value; an unkeyed one renders its initial value and isn't sent", async () => {
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => { cart.set(['tea']); plain.set(['x']); return `<main>${island('badge', '/b.js', {}, `<b>${cart.initial.length}</b><i>${plain.initial.length}</i>`)}</main>` } }),
    '/src/pages/none.tscl': async () => ({ render: () => `<main>${island('badge', '/b.js', {}, `<b>${cart.initial.length}</b>`)}</main>` }),
  }, { modes: { '/': 'server', '/none': 'server' } })
  const [html, none] = await Promise.all([h.fetch(new Request('https://x.test/')).then((r) => r.text()), h.fetch(new Request('https://x.test/none')).then((r) => r.text())])
  expect(html).toContain('<b>1</b><i>0</i>')
  const data = JSON.parse(block(html)!) as { s: Record<string, unknown> }
  expect(parse(JSON.stringify(data.s))).toEqual({ 'sent-cart': ['tea'] })
  // another request: its own value (none written), so nothing to send
  expect(none).toContain('<b>0</b>')
  expect(block(none)).toBeUndefined()
  expect(cart.initial).toEqual([]) // outside a request: the author's initial value
})

test("#836 P2: in the browser, a keyed store starts from the page's value; initial stays the author's", () => {
  const g = globalThis as { __clSent?: Record<string, unknown> }
  g.__clSent = { 'sent-theme': 'dark', 'sent-none': undefined }
  try {
    const theme = state('light', { key: 'sent-theme' })
    const none = state('x', { key: 'sent-none' })
    const other = state('light', { key: 'sent-other' })
    expect([theme.get(), none.get(), other.get()]).toEqual(['dark', undefined, 'light'])
  } finally { delete g.__clSent }
})

test('#836 P2: two stores with one key, both set in a request, fail its render, naming the key', async () => {
  const a = state(0, { key: 'sent-twice' }), b = state(0, { key: 'sent-twice' })
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => { a.set(1); b.set(2); return '<main></main>' } }) }, { modes: { '/': 'server' } })
    const res = await h.fetch(new Request('https://x.test/'))
    expect(res.status).toBe(500)
    expect(error.mock.calls.flat().map(String).join(' ')).toContain('sent-twice')
  } finally { error.mockRestore() }
})

test("review: a key the page didn't send starts from the initial value, also one named like an Object property", () => {
  const g = globalThis as { __clSent?: Record<string, unknown> }
  g.__clSent = { other: 1 }
  try { expect(state(0, { key: 'constructor' }).get()).toBe(0) } finally { delete g.__clSent }
})

test('review: a store keyed "$cl" is sent as data, not read as a tag', async () => {
  const odd = state<string>('', { key: '$cl' })
  const h = createHandler({ '/src/pages/odd.tscl': async () => ({ render: () => { odd.set('u'); return '<main></main>' } }) }, { modes: { '/odd': 'server' } })
  const html = await (await h.fetch(new Request('https://x.test/odd'))).text()
  const { s } = JSON.parse(block(html)!) as { s: unknown }
  expect(parse(JSON.stringify(s))).toEqual({ $cl: 'u' })
})

test('review: a seed that cannot be sent fails the render with a 500, on the first request and later ones', async () => {
  const { query, seed } = await import('../../src/fetch/cache.ts')
  const q = query('bad-seed', async (_: number) => ({}))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const h = createHandler({ '/src/pages/bad.tscl': async () => ({ render: () => { seed(q, 1, { f: () => 1 } as never); return '<main></main>' } }) }, { modes: { '/bad': 'server' } })
    for (let i = 0; i < 2; i++) expect((await h.fetch(new Request('https://x.test/bad'))).status).toBe(500)
  } finally { error.mockRestore() }
})

// #836: a store without a key renders its starting value in an island (shared() on the server), never a request's: a
// value the request set is lost on the page until an island changes it. In development, rendering it says so.
test('#836: an island rendering a store without a key that the request set warns in development, naming the fix', async () => {
  const unsent = state(0), same = state(0), unread = state(0)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const h = createHandler({
      '/src/pages/index.tscl': async () => ({ render: () => { unsent.set(3); return `<main>${island('badge', '/b.js', {}, `<b>${unsent.initial}</b>`)}</main>` } }),
      '/src/pages/same.tscl': async () => ({ render: () => { same.set(0); return `<main><b>${same.initial}</b></main>` } }),
      '/src/pages/unread.tscl': async () => ({ render: () => { unread.set(5); return '<main></main>' } }),
    }, { modes: { '/': 'server', '/same': 'server', '/unread': 'server' } })
    expect(await h.fetch(new Request('https://x.test/')).then((r) => r.text())).toContain('<b>0</b>') // still the starting value
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([expect.stringMatching(/a store without a key.*set in this request.*state\(initial, \{ key: '…' \}\)/s)])
    warn.mockClear()
    await h.fetch(new Request('https://x.test/')) // once per store
    await h.fetch(new Request('https://x.test/same')) // set to its starting value: nothing lost
    await h.fetch(new Request('https://x.test/unread')) // set, never rendered
    void unsent.initial // outside a request
    expect(warn).not.toHaveBeenCalled()
  } finally {
    warn.mockRestore()
  }
})

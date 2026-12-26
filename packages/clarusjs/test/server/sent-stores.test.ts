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

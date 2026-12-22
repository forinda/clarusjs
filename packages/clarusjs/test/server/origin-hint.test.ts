// #859·3: a write refused because its Origin is https and the request URL http on the same host (a proxy that ends
// HTTPS) logs a hint, once, naming the settings that fix it. Its own file: the hint is once per process.
import { expect, test, vi } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const h = createHandler({}, { endpoints: { '/src/pages/api/items.ts': async () => ({ POST: () => new Response('ok') }) } })
const post = (origin: string) => h.fetch(new Request('http://example.com:3000/api/items', { method: 'POST', headers: { origin, cookie: 'sid=secret' }, body: '' }))

test('a write from https to the same host on http is still refused, and logs the hint once', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    expect((await post('https://evil.test')).status).toBe(403)
    expect(warn).not.toHaveBeenCalled() // another site: no hint
    expect((await post('https://example.com')).status).toBe(403)
    expect((await post('https://example.com')).status).toBe(403)
    expect(warn).toHaveBeenCalledTimes(1)
    const message = String(warn.mock.calls[0]![0])
    for (const name of ['ORIGIN', '--origin', 'site.url', 'https://example.com', 'http://example.com:3000']) expect(message).toContain(name)
    expect(message).not.toContain('secret')
    expect(message).not.toContain('/api/items')
  } finally {
    warn.mockRestore()
  }
})

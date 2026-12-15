// Cloudflare's static assets (Pages, and Workers' default html_handling) answer /x/name.html with a 307 to /x/name, so
// a fragment request (fetched with redirect: 'manual', #1543) got an opaque redirect and every fragment navigation
// became a full load. With fragments on, the adapter rewrites index.frag.html to the file in _redirects (a 200 rule).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { Miniflare } from 'miniflare'
import { expect, test } from 'vitest'
import { writeCloudflareWorker } from '../src/vite/cloudflare.ts'

function site(redirects?: string): string {
  const client = mkdtempSync(resolve(tmpdir(), 'clarus-cf-frag-'))
  mkdirSync(resolve(client, 'blog/post'), { recursive: true })
  writeFileSync(resolve(client, 'index.html'), '<p>home</p>')
  writeFileSync(resolve(client, 'index.frag.html'), '<p>home frag</p>')
  writeFileSync(resolve(client, 'blog/post/index.html'), '<p>post</p>')
  writeFileSync(resolve(client, 'blog/post/index.frag.html'), '<p>post frag</p>')
  if (redirects) writeFileSync(resolve(client, '_redirects'), redirects)
  return client
}
async function get(client: string, path: string): Promise<[number, string]> {
  const mf = new Miniflare({ modules: true, script: 'export default { fetch: () => new Response("worker") }', compatibilityDate: '2025-09-01', assets: { directory: client, binding: 'ASSETS', assetConfig: { html_handling: 'auto-trailing-slash' } } })
  try {
    const r = await mf.dispatchFetch(`https://site.example${path}`, { redirect: 'manual' })
    return [r.status, r.status === 200 ? await r.text() : r.headers.get('location') ?? '']
  } finally { await mf.dispose() }
}

test('without the rules, Cloudflare redirects a fragment file (what broke fragment navigation)', async () => {
  expect(await get(site(), '/blog/post/index.frag.html')).toEqual([307, '/blog/post/index.frag'])
})

test('with fragments on, index.frag.html is served as it is, at the root and below; pages still redirect as before', async () => {
  const client = site('/old /new 301\n/* /index.html 200\n')
  writeCloudflareWorker(client, client, [], '/', true)
  writeCloudflareWorker(client, client, [], '/', true) // a second build adds nothing
  const lines = readFileSync(resolve(client, '_redirects'), 'utf8').trim().split('\n')
  // First, so a site's own catch-all (/* /index.html 200) can't answer for them; the site's rules kept after.
  expect(lines).toEqual(['/index.frag.html /index.frag 200', '/*/index.frag.html /:splat/index.frag 200', '/old /new 301', '/* /index.html 200'])
  expect(await get(client, '/blog/post/index.frag.html')).toEqual([200, '<p>post frag</p>'])
  expect(await get(client, '/index.frag.html')).toEqual([200, '<p>home frag</p>'])
  expect(await get(client, '/blog/post/index.html')).toEqual([307, '/blog/post/'])
})

test('with fragments off, _redirects is left alone', () => {
  const client = site('/old /new 301\n')
  writeCloudflareWorker(client, client, [], '/', false)
  expect(readFileSync(resolve(client, '_redirects'), 'utf8')).toBe('/old /new 301\n')
})

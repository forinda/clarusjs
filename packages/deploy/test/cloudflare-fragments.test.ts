// Cloudflare's static assets (Pages, and Workers' default html_handling) answer /x/name.html with a 307 to /x/name, so
// a fragment request (fetched with redirect: 'manual', #1543) got an opaque redirect and every fragment navigation
// became a full load. With fragments on, the adapter rewrites index.frag.html to the file in _redirects (a 200 rule).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { convertV4MiniflareOptions, Miniflare } from 'miniflare'
import { expect, test } from 'vitest'
import { writeCloudflareWorker } from '../src/cloudflare.ts'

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
async function get(client: string, path: string, mode: 'auto-trailing-slash' | 'none' = 'auto-trailing-slash'): Promise<[number, string]> {
  // Miniflare 5 declares a worker's assets in its own config; its converter takes these options as Miniflare 4 did.
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default { fetch: () => new Response("worker") }', compatibilityDate: '2025-09-01', assets: { directory: client, binding: 'ASSETS', assetConfig: { html_handling: mode } } }))
  try {
    const r = await mf.dispatchFetch(`https://site.example${path}`, { redirect: 'manual' })
    return [r.status, r.status === 200 ? await r.text() : r.headers.get('location') ?? '']
  } finally { await mf.dispose() }
}

// Each get() boots a Miniflare: three in one test passed 5 s on a Windows runner (#1873), so these get a limit sized for a hang
const boots = { timeout: 60_000 }

test('without the rules, Cloudflare redirects a fragment file (what broke fragment navigation)', boots, async () => {
  expect(await get(site(), '/blog/post/index.frag.html')).toEqual([307, '/blog/post/index.frag'])
})

test('with fragments on, index.frag.html is served as it is, at the root and below; pages still redirect as before', boots, async () => {
  const client = site('/old /new 301\n/* /index.html 200\n')
  writeCloudflareWorker(client, client, [], '/', true)
  writeCloudflareWorker(client, client, [], '/', true) // a second build adds nothing
  const lines = readFileSync(resolve(client, '_redirects'), 'utf8').trim().split('\n')
  // After the site's exact redirects (they keep Cloudflare's 2,000 static rules; dynamic ones get 100, counted from the
  // first wildcard), before its other rules, so a catch-all (/* /index.html 200) can't answer for them.
  expect(lines).toEqual(['/old /new 301', '/index.frag.html /index.frag 200', '/*/index.frag.html /:splat/index.frag 200', '/* /index.html 200'])
  expect(await get(client, '/blog/post/index.frag.html')).toEqual([200, '<p>post frag</p>'])
  expect(await get(client, '/index.frag.html')).toEqual([200, '<p>home frag</p>'])
  expect(await get(client, '/blog/post/index.html')).toEqual([307, '/blog/post/'])
})

test('with fragments off, _redirects is left alone', () => {
  const client = site('/old /new 301\n')
  writeCloudflareWorker(client, client, [], '/', false)
  expect(readFileSync(resolve(client, '_redirects'), 'utf8')).toBe('/old /new 301\n')
})

test('review: 100 exact redirects all still apply (the rules come after them, not first among the 100 dynamic ones)', async () => {
  const exact = Array.from({ length: 100 }, (_, i) => `/old-${i} /new-${i} 301`)
  const client = site([...exact, '/* /index.html 200', ''].join('\n'))
  writeCloudflareWorker(client, client, [], '/', true)
  expect(await get(client, '/old-99')).toEqual([301, '/new-99'])
  expect(await get(client, '/blog/post/index.frag.html')).toEqual([200, '<p>post frag</p>'])
})

// With html_handling 'none' (Workers), /x/index.frag.html is served as it is and the rewrite's target doesn't exist.
test('review: a wrangler config with html_handling "none" gets no rules; fragments are served as they are', async () => {
  const client = site()
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-cf-root-'))
  writeFileSync(resolve(root, 'wrangler.jsonc'), '{ "assets": { "directory": "dist/client", "html_handling": "none" } }')
  writeCloudflareWorker(client, client, [], '/', true, root)
  expect(existsSync(resolve(client, '_redirects'))).toBe(false)
  expect(await get(client, '/blog/post/index.frag.html', 'none')).toEqual([200, '<p>post frag</p>'])
})

// #1587 review: a commented-out setting is not the setting.
test.each([
  ['wrangler.jsonc', '{\n  // "html_handling": "none",\n  /* "html_handling": "none" */\n  "assets": { "directory": "dist/client", "binding": "https://x.example/a" }\n}'],
  ['wrangler.toml', '[assets]\ndirectory = "dist/client"\n# html_handling = "none"\n'],
])('a commented-out html_handling "none" in %s still gets the rules', (name, text) => {
  const client = site()
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-cf-root-'))
  writeFileSync(resolve(root, name), text)
  writeCloudflareWorker(client, client, [], '/', true, root)
  expect(readFileSync(resolve(client, '_redirects'), 'utf8')).toContain('/*/index.frag.html /:splat/index.frag 200')
})

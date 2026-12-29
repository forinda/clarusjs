// @vitest-environment happy-dom
// #1992: fragment requests stay on the page's own origin.
import { expect, test, vi } from 'vitest'

test('#1992 fragment navigation to a same-origin path starting with // fetches from this origin only', async () => {
  const { pick } = await import('../../src/runtime/fragments.ts')
  const asked: string[] = []
  vi.stubGlobal('fetch', (src: string) => { asked.push(src); return Promise.resolve(new Response('<html><body><p>x</p></body></html>', { status: 404 })) })
  // a relative link from data (passes the URL check): '/.//evil.example/x' is this origin's //evil.example/x
  const url = new URL('/.//evil.example/x', location.href)
  expect(url.origin).toBe(location.origin)
  const go = pick(url)
  expect(go).toBeTruthy()
  await (go as Function)(url, () => true, new AbortController().signal).catch(() => {})
  expect(asked.length).toBe(1)
  expect(new URL(asked[0]!, location.href).origin).toBe(location.origin)
})

test('#1992 a fragment from another origin never reaches the page', async () => {
  const { pick } = await import('../../src/runtime/fragments.ts')
  document.head.innerHTML = '<meta name="cl-build" content="b1">'
  document.body.innerHTML = '<main>home</main>'
  // another site answers with CORS allowed, copying the public build id
  vi.stubGlobal('fetch', (src: string) => Promise.resolve(new Response(new URL(src, location.href).origin === location.origin ? '' : '<html><head><meta name="cl-build" content="b1"></head><body><main id="evil"><img src="x" onerror="window.pwned=1"><script>window.pwned2=1</script></main></body></html>', { status: 200, headers: { 'content-type': 'text/html' } })))
  const url = new URL('/.//evil.example/x', location.href)
  await (pick(url) as Function)(url, () => true, new AbortController().signal).catch(() => {})
  await new Promise((r) => setTimeout(r, 50))
  expect(document.getElementById('evil')).toBeNull()
})

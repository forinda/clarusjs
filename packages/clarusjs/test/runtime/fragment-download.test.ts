// @vitest-environment happy-dom
// #1993: fragment navigation swaps in pages only, not downloads or sandboxed files.
import { expect, test, vi } from 'vitest'

const PAGE = '<html><head><meta name="cl-build" content="b1"></head><body><main id="evil"><img src="x" onerror="alert(document.cookie)"></main></body></html>'
// As a site serves a visitor's upload: as a download, sandboxed (@clarusjs/deploy's storage does both)
for (const [name, headers] of [
  ['a download', { 'content-type': 'text/html', 'content-disposition': 'attachment' }],
  ['a sandboxed file', { 'content-type': 'text/html', 'content-security-policy': "sandbox; default-src 'none'" }],
] as const) {
  test(`#1993 fragment navigation never swaps in ${name} (an upload named index.frag.html)`, async () => {
    const { pick } = await import('../../src/runtime/fragments.ts')
    document.head.innerHTML = '<meta name="cl-build" content="b1">'
    document.body.innerHTML = '<main>home</main>'
    vi.stubGlobal('fetch', (src: string) => Promise.resolve(src.startsWith('/uploads/u1/index.frag.html') ? new Response(PAGE, { headers }) : new Response('', { status: 404 })))
    const url = new URL('/uploads/u1/', location.href)
    await (pick(url) as Function)(url, () => true, new AbortController().signal).catch(() => {})
    expect(document.getElementById('evil')).toBeNull()
  })
}

// #1993 review: a page whose headers only mention the words is still swapped in
for (const [name, headers] of [
  ['a CSP that names a sandbox host', { 'content-type': 'text/html', 'content-security-policy': 'img-src https://sandbox.example' }],
  ['an inline disposition named attachment.html', { 'content-type': 'text/html', 'content-disposition': 'inline; filename="attachment.html"' }],
] as const) {
  test(`#1993 review: fragment navigation swaps in a page with ${name}`, async () => {
    const { pick } = await import('../../src/runtime/fragments.ts')
    document.head.innerHTML = '<meta name="cl-build" content="b1">'
    document.body.innerHTML = '<main>home</main>'
    vi.stubGlobal('fetch', (src: string) => Promise.resolve(src.startsWith('/b/index.frag.html') ? new Response('<html><head><meta name="cl-build" content="b1"></head><body><main id="b">B</main></body></html>', { headers }) : new Response('', { status: 404 })))
    const url = new URL('/b/', location.href)
    await (pick(url) as Function)(url, () => true, new AbortController().signal)
    expect(document.getElementById('b')?.textContent).toBe('B')
  })
}

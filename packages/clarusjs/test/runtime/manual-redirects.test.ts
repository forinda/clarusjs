// @vitest-environment happy-dom
// #1543: the navigator's own requests (a page's fragment, a client route's __data.json) don't follow a guard's
// redirect. Followed, a redirect to another origin (a sign-in provider) failed as a CORS error, reported as a failed
// navigation after a stray GET to the provider (G1), and a same-origin one fetched the target for nothing (G2). Not followed, it's an opaque redirect (status 0): the page loads normally, unreported, and the
// browser follows the redirect once.
import { afterEach, expect, test, vi } from 'vitest'
import { show } from '../../src/runtime/router.ts'

// The Navigation API, as far as the navigator uses it: fragments.ts takes over navigations on import.
let listener!: (e: unknown) => void
vi.stubGlobal('navigation', { addEventListener: (_: string, l: (e: unknown) => void) => (listener = l) })
await import('../../src/runtime/fragments.ts')
vi.unstubAllGlobals()

afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = '' })

// A server whose guard redirects every request it sees, to `to`, and what reached each origin.
const guarded = (to: string) => {
  const hits: string[] = []
  const fetch = vi.fn(async (src: string, init?: RequestInit) => {
    hits.push(src) // the guard runs
    if (init?.redirect == 'manual') return { ok: false, status: 0, type: 'opaqueredirect', redirected: false, text: async () => '' } as unknown as Response
    hits.push(to) // followed: the target is asked too
    if (new URL(to, 'http://x').origin != 'http://x') throw new TypeError('Failed to fetch') // CORS
    return Object.defineProperty(new Response('<title>Sign in</title><body><h1>Sign in</h1></body>'), 'redirected', { value: true })
  })
  return { hits, fetch }
}

const navigate = (url: string) => {
  let handler!: () => Promise<void>
  const assign = vi.fn()
  vi.stubGlobal('location', { href: 'http://x/', reload: vi.fn(), assign })
  listener({
    canIntercept: true, hashChange: false, downloadRequest: null, formData: null, navigationType: 'push',
    destination: { url, sameDocument: false }, signal: new AbortController().signal, scroll() {},
    intercept: (o: { handler(): Promise<void> }) => (handler = o.handler),
  })
  return { run: () => handler(), assign }
}

for (const [name, to] of [['G1: to another origin', 'https://id.example/login'], ['G2: on the same origin', '/sign-in/index.frag.html']]) {
  test(`#1543 ${name}: a guard redirecting a fragment request loads the page normally, unreported, nothing sent to its target`, async () => {
    document.body.innerHTML = '<h1>Old</h1>'
    const server = guarded(to)
    const page = `/account-${name.slice(0, 2)}` // a URL that once loaded normally is never taken over again
    const { run, assign } = navigate(`http://x${page}`)
    vi.stubGlobal('fetch', server.fetch)
    await expect(run()).resolves.toBeUndefined() // no navigateerror
    await new Promise((r) => setTimeout(r))
    expect(assign).toHaveBeenCalledWith(`http://x${page}`) // the browser follows the redirect once
    expect(server.hits).toEqual([`${page}/index.frag.html`]) // nothing sent to the target
    expect(document.body.innerHTML).toBe('<h1>Old</h1>')
  })

  test(`#1543 ${name}: a guard redirecting a client route's data request loads the page normally, nothing sent to its target`, async () => {
    const server = guarded(to.replace('index.frag.html', '__data.json'))
    vi.stubGlobal('fetch', server.fetch)
    const render = vi.fn(() => '<p>wrong</p>')
    await expect(show(new URL('http://x/app'), { r: '/r.js', params: {} }, () => true, undefined, async () => ({ render }))).rejects.toBe(0) // under 500: loads normally
    expect(server.hits).toEqual(['/app/__data.json'])
    expect(render).not.toHaveBeenCalled()
  })
}

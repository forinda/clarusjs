// #1754 part 3 (#859 P2): a server page takes a form's POST. Its .load.ts exports POST; a fail() (or a defineHandler()
// body that fails its schema, from a form post) renders the page again at that status, its load() given `posted`: the
// values sent and the errors by path, so a form without JavaScript comes back filled in, with each error by its field.
import { expect, test } from 'vitest'
import { createHandler, defineHandler, fail, redirect, type RequestHandler } from '../../src/server/handler.ts'

const doc = (body: string) => `<!doctype html><html><head><title>T</title></head><body>${body}</body></html>`
const schema = { '~standard': { version: 1, vendor: 'test', validate: (v: unknown) => {
  const { email, address } = v as { email?: string; address?: { city?: string } }
  const issues = [
    ...(email?.includes('@') ? [] : [{ message: 'Enter an email address', path: ['email'] }]),
    ...(address?.city ? [] : [{ message: 'Enter a city', path: ['address', 'city'] }]),
  ]
  return issues.length ? { issues } : { value: v }
} } } as const

function app(post: RequestHandler, mode: 'server' | 'static' = 'server', seen: unknown[] = []) {
  return createHandler(
    { '/src/pages/signup.tscl': async () => ({ render: (props: { posted?: { values: { email?: string }; errors: Record<string, string> } }) => doc(`<form method="post"><input name="email" value="${props.posted?.values.email ?? ''}"><small>${props.posted?.errors.email ?? ''}</small></form>`) }) },
    {
      modes: { '/*': mode },
      data: { '/src/pages/signup.load.ts': async () => ({ POST: post, load: ({ posted }: { posted?: unknown }) => { seen.push(posted); return { posted } } }) },
    },
  )
}
const form = (body: Record<string, string>, headers: Record<string, string> = {}) =>
  new Request('http://x/signup', { method: 'POST', headers: { origin: 'http://x', 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body) })

test('a body that fails the schema renders the page again at 400, with the values sent and each error by path', async () => {
  const seen: unknown[] = []
  const h = app(defineHandler({ body: schema }, () => redirect('/thanks', 303)), 'server', seen)
  const res = await h.fetch(form({ email: 'ada', 'address.city': '' }))
  expect(res.status).toBe(400)
  expect(res.headers.get('content-type')).toMatch(/text\/html/)
  const html = await res.text()
  expect(html).toContain('<input name="email" value="ada">')
  expect(html).toContain('<small>Enter an email address</small>')
  expect(seen).toEqual([{ values: { email: 'ada', address: { city: '' } }, errors: { email: 'Enter an email address', 'address.city': 'Enter a city' } }])
})

test('a valid body runs the handler: its redirect is the answer, and load() is not called', async () => {
  const seen: unknown[] = []
  const res = await app(defineHandler({ body: schema }, () => redirect('/thanks', 303)), 'server', seen).fetch(form({ email: 'a@b.c', 'address.city': 'Nairobi' }))
  expect(res.status).toBe(303)
  expect(res.headers.get('location')).toBe('/thanks')
  expect(seen).toEqual([])
})

test('fail(status, { values, errors }) from the handler renders the page at that status (a check only the server can make)', async () => {
  const res = await app(() => fail(409, { values: { email: 'taken@x.y' }, errors: { email: 'That email has an account' } })).fetch(form({ email: 'taken@x.y' }))
  expect(res.status).toBe(409)
  expect(await res.text()).toContain('<small>That email has an account</small>')
})

test('a page without POST, or one built once, answers 405 naming what it allows', async () => {
  const none = createHandler({ '/src/pages/signup.tscl': async () => ({ render: () => doc('x') }) }, { modes: { '/*': 'server' } })
  const res = await none.fetch(form({}))
  expect(res.status).toBe(405)
  expect(res.headers.get('allow')).toBe('GET, HEAD')
  const built = await app(() => redirect('/', 303), 'static').fetch(form({}))
  expect(built.status).toBe(405)
  expect(await built.text()).toMatch(/'server'/)
})

test('a POST from another site is refused before the handler runs', async () => {
  let ran = false
  const res = await app(() => { ran = true; return redirect('/', 303) }).fetch(form({}, { origin: 'http://evil' }))
  expect(res.status).toBe(403)
  expect(ran).toBe(false)
})

test('a JSON body that fails keeps the endpoint answer (400 problem JSON): only a form post re-renders', async () => {
  const res = await app(defineHandler({ body: schema }, () => redirect('/', 303))).fetch(new Request('http://x/signup', { method: 'POST', headers: { origin: 'http://x', 'content-type': 'application/json' }, body: '{"email":"x"}' }))
  expect(res.status).toBe(400)
  expect(res.headers.get('content-type')).toBe('application/problem+json')
})

test('fail() is a problem JSON answer too, for a fetch() from an island', async () => {
  const res = fail(422, { errors: { email: 'Taken' } })
  expect(res.status).toBe(422)
  expect(await res.json()).toMatchObject({ status: 422, errors: { email: 'Taken' } })
})

// #1818: a page's own POST has a body limit, as an endpoint's does: the host asks routeBodyLimit() before it reads the
// body, so a form posting a file to its page isn't refused at the site's 1 MB
test('#1818: routeBodyLimit() is the page POST\'s defineHandler({ bodyLimit }) (else the module\'s config), and nothing for GET', async () => {
  const own = app(defineHandler({ body: schema, bodyLimit: 5_000_000 }, () => redirect('/', 303)))
  expect(await own.routeBodyLimit('http://x/signup', 'POST')).toBe(5_000_000)
  expect(await own.routeBodyLimit('http://x/signup', 'GET')).toBeUndefined()
  const plain = app(() => redirect('/', 303))
  expect(await plain.routeBodyLimit('http://x/signup', 'POST')).toBeUndefined()
  // built once: it takes no POST, so no limit of its own
  expect(await app(defineHandler({ body: schema, bodyLimit: 5_000_000 }, () => redirect('/', 303)), 'static').routeBodyLimit('http://x/signup', 'POST')).toBeUndefined()
  const configured = createHandler(
    { '/src/pages/signup.tscl': async () => ({ render: () => doc('x') }) },
    { modes: { '/*': 'server' }, data: { '/src/pages/signup.load.ts': async () => ({ POST: () => redirect('/', 303), config: { bodyLimit: 3_000_000 } }) } },
  )
  expect(await configured.routeBodyLimit('http://x/signup', 'POST')).toBe(3_000_000)
})

test('#1923: a server page that takes POST says so in Allow (405 and OPTIONS); a static one, and a path no page has, do not', async () => {
  const h = app(() => new Response('ok'))
  const put = await h.fetch(new Request('http://x/signup', { method: 'PUT', headers: { origin: 'http://x' } }))
  expect([put.status, put.headers.get('allow')]).toEqual([405, 'GET, HEAD, POST'])
  const options = await h.fetch(new Request('http://x/signup', { method: 'OPTIONS' }))
  expect([options.status, options.headers.get('allow')]).toEqual([204, 'GET, HEAD, POST'])
  const built = app(() => new Response('ok'), 'static')
  expect((await built.fetch(new Request('http://x/signup', { method: 'OPTIONS' }))).headers.get('allow')).toBe('GET, HEAD')
  // a path no route answers is a 404, whatever the method
  for (const method of ['OPTIONS', 'PUT', 'DELETE']) expect((await h.fetch(new Request('http://x/nowhere', { method, headers: { origin: 'http://x' } }))).status, method).toBe(404)
})

test('#1975: fail() takes an error status only, as error() does', async () => {
  const { fail } = await import('../../src/server/endpoint.ts')
  for (const bad of [200, 302, 399, 600, 422.5, NaN]) expect(() => fail(bad, {}), String(bad)).toThrow(/fail\(.*\): the status must be a whole number from 400 to 599/)
  expect(fail(409, { errors: { email: 'taken' } }).status).toBe(409)
})

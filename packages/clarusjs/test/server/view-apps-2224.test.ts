// #2224: each built server's views are its own: two in one process render their own in their requests (the last one
// loaded won before), and outside a request render() says it can't tell whose. #2233: h() outside a request gives URLs
// the build's base. #2237: renderText() writes a root-relative link against the site's URL.
import { afterEach, expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { h, registerViews, render, renderText } from '../../src/server/views.ts'

afterEach(() => { delete (globalThis as { __clViewApps?: unknown }).__clViewApps; delete (globalThis as { __clViewsLast?: unknown }).__clViewsLast })
const view = (html: string) => async () => ({ render: () => html })

function server(id: string, text: string) {
  registerViews({ '/src/emails/hi.tscl': view(`<p>${text}</p>`) }, { id })
  return createHandler({}, { endpoints: { '/src/pages/api/hi.ts': async () => ({ GET: async () => new Response(await render('emails/hi')) }) } } as never)
}

test('two servers, each its own views in its requests; outside one, an error', async () => {
  const a = server('a', 'A')
  const b = server('b', 'B')
  expect(await (await a.fetch(new Request('https://x.test/api/hi'))).text()).toBe('<p>A</p>')
  expect(await (await b.fetch(new Request('https://x.test/api/hi'))).text()).toBe('<p>B</p>')
  await expect(render('emails/hi')).rejects.toThrow('clarusjs: 2 built servers are loaded in this process, each with its own views: render() outside a request can\'t tell whose')
})

test('the same server registering again (a dev reload) replaces its views', async () => {
  registerViews({ '/src/emails/hi.tscl': view('<p>1</p>') }, { id: 'a' })
  registerViews({ '/src/emails/hi.tscl': view('<p>2</p>') }, { id: 'a' })
  expect(await render('emails/hi')).toBe('<p>2</p>')
})

test("h() outside a request: the build's base", async () => {
  registerViews({}, { id: 'a', base: '/sub/' })
  expect(String((await h('a', { href: '/hx' }, ['h'])).html)).toBe('<a href="/sub/hx">h</a>')
})

test("renderText(): a root-relative link against the site's URL", async () => {
  registerViews({ '/src/emails/links.tscl': view('<p><a href="/sub/x">x</a> <a href="https://e.com/">e</a></p>') }, { id: 'a', site: 'https://acme.example' })
  expect(await renderText('emails/links')).toBe('x (https://acme.example/sub/x) e (https://e.com/)\n')
})

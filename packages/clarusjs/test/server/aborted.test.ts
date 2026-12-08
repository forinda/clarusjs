// #868 C2: once the client has gone (request.signal aborted), the handler stops between phases: no load() after a
// guard, no render after load().
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

function app() {
  const ran: string[] = []
  const gone = new AbortController()
  const h = createHandler(
    {
      '/src/pages/a/index.tscl': async () => ({ render: () => (ran.push('render a'), '<h1>a</h1>') }),
      '/src/pages/b.tscl': async () => ({ render: () => (ran.push('render b'), '<h1>b</h1>') }),
    },
    {
      modes: { '/a': 'server', '/b': 'server' },
      guards: { '/src/pages/a/+guard.ts': async () => ({ guard: () => { ran.push('guard'); gone.abort() } }) },
      data: {
        '/src/pages/a/index.load.ts': async () => ({ load: () => (ran.push('load a'), {}) }),
        '/src/pages/b.load.ts': async () => ({ load: () => { ran.push('load b'); gone.abort(); return {} } }),
      },
    },
  )
  const call = (path: string) => h.fetch(new Request(`https://x.test${path}`, { signal: gone.signal }))
  return { ran, call }
}

test('#868: a client gone during a guard: load() and the render never run', async () => {
  const { ran, call } = app()
  const res = await call('/a')
  expect(ran).toEqual(['guard'])
  expect(res.status).toBe(499)
})

test('#868: a client gone during load(): the page isn\'t rendered', async () => {
  const { ran, call } = app()
  await call('/b')
  expect(ran).toEqual(['load b'])
})

test('a client still there gets the page', async () => {
  const h = createHandler({ '/src/pages/c.tscl': async () => ({ render: () => '<h1>c</h1>' }) }, { modes: { '/c': 'server' } })
  expect(await (await h.fetch(new Request('https://x.test/c', { signal: new AbortController().signal }))).text()).toContain('<h1>c</h1>')
})

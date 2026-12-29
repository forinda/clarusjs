// #2014: vite preview serves every built page, whatever its name or param.
import { expect, test, vi } from 'vitest'
import { preview } from 'vite'
import { app, build } from './sweep/h.ts'
import clarusjs from '../../src/vite/plugin.ts'
vi.setConfig({ testTimeout: 120_000 })
const doc = (t: string) => `@input id: string = ''\n<html><head><title>${t}</title></head><body><h1>${t} {{ id }}</h1></body></html>`
test('#2014 vite preview serves pages with odd names, and a page whose param holds a %XX sequence', async () => {
  const root = app({
    'src/pages/index.tscl': doc('Home'),
    'src/pages/my page.tscl': doc('Space'),
    'src/pages/café.tscl': doc('Cafe'),
    'src/pages/100%.tscl': doc('Pct'),
    'src/pages/p/[id].tscl': doc('P'),
    'src/pages/p/[id].load.ts': `export const entries = () => [{ id: 'a%20b' }, { id: '50%' }, { id: 'x y' }]\nexport const load = ({ params }) => ({ id: params.id })\n`,
    'src/pages/404.tscl': doc('NotFound'),
  })
  await build(root)
  const results: Record<string, string> = {}
  const server = await preview({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()], preview: { port: 0 } })
  try {
    const a = server.httpServer.address()
    const origin = `http://localhost:${typeof a === 'object' && a ? a.port : 0}`
    for (const [path, want] of [['/my%20page', 'Space'], ['/caf%C3%A9', 'Cafe'], ['/100%25', 'Pct'], ['/p/a%2520b', 'P a%20b'], ['/p/50%25', 'P 50%'], ['/p/x%20y', 'P x y']]) {
      const r = await fetch(origin + path, { redirect: 'manual' })
      const t = await r.text()
      results[path] = `${r.status} ${/<h1[^>]*>([^<]*)/.exec(t)?.[1] ?? ''} ${r.headers.get('location') ?? ''}`
    }
  } finally { await server.close() }
  expect(results).toEqual({ '/my%20page': '200 Space  ', '/caf%C3%A9': '200 Cafe  ', '/100%25': '200 Pct  ', '/p/a%2520b': '200 P a%20b ', '/p/50%25': '200 P 50% ', '/p/x%20y': '200 P x y ' })
}, 120_000)

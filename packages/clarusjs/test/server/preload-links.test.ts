// #834 P2 (#1879 review): a page's modulepreload links come from its islands' src attributes, which the server wrote
// escaped. Read back, they're decoded first, so a base with an & names the same URL and finds the chunk's imports.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const island = '/a&b/assets/counter.js'
const h = createHandler(
  { '/src/pages/index.tscl': async () => ({ render: () => '<main><cl-island c="counter" src="/a&amp;b/assets/counter.js" p="{}"><button>0</button></cl-island></main>' }) },
  { fragments: true, loaderUrl: '/a&b/assets/cl-loader.js', navUrl: '/a&b/assets/cl-nav.js', preloads: { [island]: ['/a&b/assets/dom.js'], '/a&b/assets/cl-nav.js': ['/a&b/assets/cl-loader.js'] } },
)
const links = (html: string) => [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]!.replace(/&amp;/g, '&'))

test('#1879 review: an island URL with an & is preloaded as the URL the island imports, with its imports', async () => {
  const page = await (await h.fetch(new Request('https://x.test/'))).text()
  expect(links(page)).toEqual(expect.arrayContaining([island, '/a&b/assets/dom.js', '/a&b/assets/cl-loader.js']))
  expect(page).not.toContain('&amp;amp;')
  // a fragment lists the island's imports too
  const frag = await (await h.fetch(new Request('https://x.test/index.frag.html'))).text()
  expect(links(frag)).toContain('/a&b/assets/dom.js')
})

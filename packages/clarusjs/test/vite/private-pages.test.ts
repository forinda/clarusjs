// #1649: a _ page used to be served; the dev server says why it isn't any more.
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { privatePageWarnings } from '../../src/vite/dev-server.ts'
import type { Files } from '../../src/vite/graph.ts'

test('a _ page in a pages folder is named, from any page source; + files and API folders are not', () => {
  // Built with resolve(), so the paths are the platform's own (D:\\app\\… on Windows).
  const at = (f: string) => resolve('/app', f)
  const tree: Record<string, string[]> = {
    [at('src/pages')]: ['index.tscl', '_draft.tscl', '_intro.md', '+layout.tscl', 'blog/_wip.tscl'].map((f) => at(`src/pages/${f}`)),
    [at('src/api')]: [at('src/api/_x.tscl')],
  }
  const files = { find: (dir: string) => tree[dir] ?? [], folders: [{ dir: 'src/pages', prefix: '' }, { dir: 'src/api', prefix: '/api', api: true }] } as unknown as Files
  expect(privatePageWarnings(at('.'), files)).toEqual([
    "clarusjs: src/pages/_draft.tscl isn't a page: files starting with _ are private (#1649). Rename it to serve it.",
    "clarusjs: src/pages/_intro.md isn't a page: files starting with _ are private (#1649). Rename it to serve it.",
    "clarusjs: src/pages/blog/_wip.tscl isn't a page: files starting with _ are private (#1649). Rename it to serve it.",
  ])
})

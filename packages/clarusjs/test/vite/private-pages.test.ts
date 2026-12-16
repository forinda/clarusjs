// #1649: a _ page used to be served; the dev server says why it isn't any more.
import { expect, test } from 'vitest'
import { privatePageWarnings } from '../../src/vite/dev-server.ts'
import type { Files } from '../../src/vite/graph.ts'

test('a _ page in a pages folder is named; _ helpers, + files and API folders are not', () => {
  const tree: Record<string, string[]> = {
    '/app/src/pages': ['/app/src/pages/index.tscl', '/app/src/pages/_draft.tscl', '/app/src/pages/_util.ts', '/app/src/pages/+layout.tscl', '/app/src/pages/blog/_wip.tscl'],
    '/app/src/api': ['/app/src/api/_x.tscl'],
  }
  const files = { find: (dir: string) => tree[dir] ?? [], folders: [{ dir: 'src/pages', prefix: '' }, { dir: 'src/api', prefix: '/api', api: true }] } as unknown as Files
  expect(privatePageWarnings('/app', files)).toEqual([
    "clarusjs: src/pages/_draft.tscl isn't a page: files starting with _ are private (#1649). Rename it to serve it.",
    "clarusjs: src/pages/blog/_wip.tscl isn't a page: files starting with _ are private (#1649). Rename it to serve it.",
  ])
})

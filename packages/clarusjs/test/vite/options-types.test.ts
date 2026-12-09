import { expect, test } from 'vitest'
import type { ClarusOptions } from '../../src/vite/options.ts'

// Checked by `pnpm typecheck`: a route's mode is one of the three, so the editor offers them and catches a typo.
test('routes take a rendering mode, not any string', () => {
  const ok: ClarusOptions = { routes: { '/account/*': 'server', '/app/*': 'client', '/': 'static' } }
  // @ts-expect-error 'srever' isn't a rendering mode
  const typo: ClarusOptions = { routes: { '/account/*': 'srever' } }
  expect([ok, typo]).toHaveLength(2)
})

test('layouts take route patterns: a route, a folder with /*, or any path starting with /', () => {
  const ok: ClarusOptions = { layouts: [{ layout: '/src/layouts/site.tscl', include: ['/*', '/docs/*', '/about'], exclude: ['/docs/drafts/*'] }] }
  // @ts-expect-error a route pattern starts with /
  const relative: ClarusOptions = { layouts: [{ layout: '/src/layouts/site.tscl', include: ['docs/*'] }] }
  // @ts-expect-error a route pattern starts with /
  const route: ClarusOptions = { routes: { 'account/*': 'server' } }
  expect([ok, relative, route]).toHaveLength(3)
})

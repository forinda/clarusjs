import { expect, test } from 'vitest'
import type { ClarusOptions } from '../../src/vite/options.ts'

// Checked by `pnpm typecheck`: a route's mode is one of the three, so the editor offers them and catches a typo.
test('routes take a rendering mode, not any string', () => {
  const ok: ClarusOptions = { routes: { '/account/*': 'server', '/app/*': 'client', '/': 'static' } }
  // @ts-expect-error 'srever' isn't a rendering mode
  const typo: ClarusOptions = { routes: { '/account/*': 'srever' } }
  expect([ok, typo]).toHaveLength(2)
})

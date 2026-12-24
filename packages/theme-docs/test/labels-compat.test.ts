// #1797 review: keys added after a release don't break a translation typed as Labels before them (pnpm typecheck).
import { expect, test } from 'vitest'
import { LABELS, type Labels } from '../src/nav.ts'

test('a full translation typed as Labels, without the full-screen bar\'s keys, still compiles; English fills those in', () => {
  const { exitFullScreen: _a, oneLine: _b, lines: _c, exit: _d, copyFailed: _e, ...before } = LABELS
  const old: Labels = before
  expect(old.copy).toBe('Copy')
})

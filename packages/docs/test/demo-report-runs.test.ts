import { expect, test } from 'vitest'
import { runKey } from '../src/demo-report-runs.ts'

test('runKey cuts ?run= at 40 characters without splitting one (the page encodes it into a link)', () => {
  const key = runKey(new URL(`http://x/?run=${'a'.repeat(39)}😀😀`))
  expect(key).toBe(`${'a'.repeat(39)}😀`)
  expect(() => encodeURIComponent(key)).not.toThrow()
})

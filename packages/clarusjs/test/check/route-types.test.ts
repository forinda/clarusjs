import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { methodsOf } from '../../src/check/route-types.ts'

test('#1604: an endpoint file is parsed again only once it changes (the dev server rewrites the types on every save)', () => {
  const file = resolve(mkdtempSync(resolve(tmpdir(), 'cl-1604-')), 'a.ts')
  writeFileSync(file, 'export const GET = () => 1\n')
  utimesSync(file, 1000, 1000)
  const first = methodsOf(file)
  expect(first).toEqual(['GET'])
  expect(methodsOf(file)).toBe(first) // the same result, not parsed again
  writeFileSync(file, 'export const GET = () => 1\nexport const POST = () => 1\n')
  utimesSync(file, 2000, 2000)
  expect(methodsOf(file)).toEqual(['GET', 'POST'])
})

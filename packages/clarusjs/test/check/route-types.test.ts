import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { methodsOf } from '../../src/check/route-types.ts'
import { routesDeclaration, routeTypesDeclarations } from '../../src/check/generate.ts'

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

test('#2024: only whole param segments are params in routes.d.ts and $types.d.ts ([my-id] and post-[slug] are literal)', () => {
  const routes = routesDeclaration(['src/pages/[my-id].tscl', 'src/pages/post-[slug].tscl', 'src/pages/docs/[[...rest]].tscl', 'src/pages/[id].tscl'])
  expect(routes).toContain('"/[my-id]": {}')
  expect(routes).toContain('"/post-[slug]": {}')
  expect(routes).toContain('"/docs/[[...rest]]": { rest?: string | undefined }')
  expect(routes).toContain('"/[id]": { id: string }')
  const [[, types]] = routeTypesDeclarations(['src/pages/[my-id].tscl'], () => false)
  expect(types).not.toContain('my-id: string')
})

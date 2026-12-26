// #1594: .clarusjs/endpoints.d.ts maps each endpoint route → its methods' handler types (typeof import), for api() from
// clarusjs/fetch. A module's methods are read from its source, without running it, as the server answers them.
import { expect, test } from 'vitest'
import { exportedMethods } from '../../src/check/endpoint-exports.ts'
import { endpointsDeclaration } from '../../src/check/generate.ts'

test('exportedMethods: value exports by exported name; type-only and renamed-away exports are not methods', () => {
  expect(exportedMethods('export const GET = () => new Response(); export async function POST() {}')).toEqual(['GET', 'POST'])
  expect(exportedMethods('const GET = 1; export { GET as limit }')).toEqual([])
  expect(exportedMethods('const answer = 1; export { answer as GET }')).toEqual(['GET'])
  expect(exportedMethods('type H = 1; export { type H as GET }')).toEqual([])
  expect(exportedMethods('export type GET = string; export const helper = 1')).toEqual([])
  expect(exportedMethods('export const = ;')).toBeNull()
  // review: export * may re-export methods, which can't be told from this file: unknown, so still an endpoint
  expect(exportedMethods("export * from './impl.ts'")).toBeNull()
  // #1597 review: names bound by a destructuring export
  expect(exportedMethods('export const { GET, POST: post } = h; export const [PUT] = l; export const { ...DELETE } = r')).toEqual(['GET', 'PUT', 'DELETE'])
})

test('endpointsDeclaration: each endpoint route → its methods as typeof import; a module with none is left out', () => {
  const out = endpointsDeclaration([
    { file: 'src/pages/api/users/[id].ts', methods: ['GET', 'PATCH'] },
    { file: 'src/pages/api/files/[...path].ts', methods: ['GET'] },
    { file: 'src/pages/api/index.ts', methods: ['POST'] },
    { file: 'src/pages/api/helpers.ts', methods: [] },
  ])
  expect(out).toContain("declare module 'clarusjs/fetch' {")
  expect(out).toContain('    "/api/users/[id]": { GET: typeof import("../src/pages/api/users/[id].ts").GET; PATCH: typeof import("../src/pages/api/users/[id].ts").PATCH }')
  expect(out).toContain('    "/api/files/[...path]": { GET: typeof import("../src/pages/api/files/[...path].ts").GET }')
  expect(out).toContain('    "/api": { POST: typeof import("../src/pages/api/index.ts").POST }')
  expect(out).not.toContain('helpers')
  expect(out).toMatch(/export \{\}\n$/)
})

test('#896: fallback is an endpoint\'s handler; api() types it for every method the module doesn\'t export', () => {
  expect(exportedMethods('export const fallback = () => new Response(); export const GET = () => new Response()')).toEqual(['fallback', 'GET'])
  const out = endpointsDeclaration([{ file: 'src/pages/api/proxy.ts', methods: ['GET', 'fallback'] }])
  const line = out.split('\n').find((l) => l.includes('"/api/proxy"'))!
  expect(line).toContain('GET: typeof import("../src/pages/api/proxy.ts").GET')
  expect(line).toContain('PUT: typeof import("../src/pages/api/proxy.ts").fallback')
  expect(line).toContain('OPTIONS: typeof import("../src/pages/api/proxy.ts").fallback')
  expect(line).not.toContain('HEAD') // HEAD is GET's
  expect(line).not.toContain('fallback:')
})

test('#1846 review: an endpoint whose methods come through export * gets fallback\'s typing too', () => {
  const out = endpointsDeclaration([{ file: 'src/pages/api/proxy.ts', methods: null }])
  expect(out).toContain('"/api/proxy": __ClHandled<typeof import("../src/pages/api/proxy.ts")>')
  expect(out).toMatch(/^type __ClHandled<T> = /m)
})

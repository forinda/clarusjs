// #1595: the endpoint manifest (each route, its methods, their params and JSON Schemas) and the OpenAPI document made
// from it. Plain endpoints are read from their source; only endpoint() modules are loaded, for their schemas.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { z } from 'zod'
import { endpoint } from '../../src/server/handler.ts'
import { endpointEntries, fromModules, toOpenApi, type EndpointEntry } from '../../src/vite/endpoint-manifest.ts'

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-manifest-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(resolve(root, file, '..'), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}

const noJson = { '~standard': { version: 1 as const, vendor: 'old', validate: (v: unknown) => ({ value: v }) } }
const broken = { '~standard': { version: 1 as const, vendor: 'x', validate: (v: unknown) => ({ value: v }), jsonSchema: { input: () => { throw new Error('cannot') }, output: () => { throw new Error('cannot') } } } }

test('endpointEntries: plain endpoints from their source (methods, params); endpoint() modules loaded for their schemas', async () => {
  const root = project({
    'src/pages/api/users/[id].ts': "import { endpoint } from 'clarusjs/server'\nexport const PATCH = 1\nexport const GET = 2\n",
    'src/pages/api/plain/[...path].ts': 'export const GET = () => new Response()\n',
    'src/pages/api/helpers.ts': 'export const helper = 1\n',
  })
  const loaded: string[] = []
  const entries = await endpointEntries(root, fromModules(async (file) => {
    loaded.push(file)
    return {
      PATCH: endpoint({ params: z.object({ id: z.coerce.number() }), body: z.object({ name: z.string() }), response: z.object({ id: z.number() }) }, () => ({ id: 1 })),
      GET: () => new Response(),
    }
  }))
  expect(loaded).toEqual(['/src/pages/api/users/[id].ts'])
  expect(entries.map((e) => e.route)).toEqual(['/api/plain/[...path]', '/api/users/[id]'])
  const users = entries[1]!
  expect(users.file).toBe('src/pages/api/users/[id].ts')
  const patch = users.methods.find((m) => m.method === 'PATCH')!
  expect(patch.params).toEqual(['id'])
  expect(patch.schemas.body).toMatchObject({ type: 'object', properties: { name: { type: 'string' } }, required: ['name'] })
  expect(patch.schemas.response).toMatchObject({ properties: { id: { type: 'number' } } })
  expect(users.methods.find((m) => m.method === 'GET')!.schemas).toEqual({})
  expect(entries[0]!.methods).toEqual([{ method: 'GET', params: ['path'], schemas: {} }])
})

test('endpointEntries: a schema without JSON Schema, or whose converter throws, is null with a note', async () => {
  const root = project({ 'src/pages/api/x.ts': "import { endpoint } from 'clarusjs/server'\nexport const POST = 1\n" })
  const [entry] = await endpointEntries(root, fromModules(async () => ({ POST: endpoint({ body: noJson, query: broken }, () => null) })))
  const post = entry!.methods[0]!
  expect(post.schemas).toEqual({ body: null, query: null })
  expect(post.notes).toEqual(['query: its JSON Schema failed: cannot', 'body: the schema (old) has no JSON Schema converter'])
})

test('endpointEntries: a module that fails to load keeps its methods, with a note', async () => {
  const root = project({ 'src/pages/api/x.ts': "import { endpoint } from 'clarusjs/server'\nexport const POST = 1\n" })
  const [entry] = await endpointEntries(root, fromModules(async () => { throw new Error('boom') }))
  expect(entry!.methods).toEqual([{ method: 'POST', params: [], schemas: {}, notes: ["couldn't load the module: boom"] }])
})

test('toOpenApi: paths, operation ids, tags, parameters, request body, responses and problem details', () => {
  const entries: EndpointEntry[] = [{
    route: '/api/users/[id]', file: 'src/pages/api/users/[id].ts',
    methods: [{
      method: 'PATCH', params: ['id'],
      schemas: {
        params: { type: 'object', properties: { id: { type: 'number' } }, required: ['id'] },
        query: { type: 'object', properties: { notify: { type: 'boolean' }, tag: { type: 'array', items: { type: 'string' } } }, required: ['tag'] },
        body: { type: 'object', properties: { name: { type: 'string' } } },
        response: { type: 'object', properties: { id: { type: 'number' } } },
      },
    }, { method: 'GET', params: ['id'], schemas: {} }],
  }, { route: '/health', file: 'src/pages/health.ts', methods: [{ method: 'GET', params: [], schemas: { body: null }, notes: ['body: the schema (old) has no JSON Schema converter'] }] }]
  const doc = toOpenApi(entries, { title: 'App', version: '1.2.3' }) as any
  expect(doc.openapi).toBe('3.1.0')
  expect(doc.info).toEqual({ title: 'App', version: '1.2.3' })
  const patch = doc.paths['/api/users/{id}'].patch
  expect(patch.operationId).toBe('patchApiUsersById')
  expect(patch.tags).toEqual(['users'])
  expect(patch.parameters).toEqual([
    { name: 'id', in: 'path', required: true, schema: { type: 'number' } },
    { name: 'notify', in: 'query', required: false, schema: { type: 'boolean' } },
    { name: 'tag', in: 'query', required: true, schema: { type: 'array', items: { type: 'string' } } },
  ])
  expect(patch.requestBody).toEqual({ required: true, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' } } } } } })
  expect(patch.responses['200']).toEqual({ description: 'OK', content: { 'application/json': { schema: { type: 'object', properties: { id: { type: 'number' } } } } } })
  expect(patch.responses['400'].content['application/problem+json'].schema).toEqual({ $ref: '#/components/schemas/Problem' })
  expect(patch.responses['413']).toBeDefined()
  const get = doc.paths['/api/users/{id}'].get
  expect(get.parameters).toEqual([{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }])
  expect(get.responses).toEqual({ '200': { description: 'OK' } })
  const health = doc.paths['/health'].get
  expect(health.tags).toEqual(['health'])
  expect(health.requestBody.content['application/json'].schema).toEqual({})
  expect(health['x-clarusjs-note']).toEqual(['body: the schema (old) has no JSON Schema converter'])
  expect(doc.components.schemas.Problem.properties).toHaveProperty('issues')
})

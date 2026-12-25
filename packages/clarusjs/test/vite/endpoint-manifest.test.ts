// #1595: the endpoint manifest (each route, its methods, their params and JSON Schemas) and the OpenAPI document made
// from it. Plain endpoints are read from their source; only defineHandler() modules are loaded, for their schemas.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { z } from 'zod'
import { defineHandler } from '../../src/server/handler.ts'
import { endpointEntries, fromBuild, fromModules, toOpenApi, type EndpointEntry } from '../../src/vite/endpoint-manifest.ts'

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

test('endpointEntries: plain endpoints from their source (methods, params); defineHandler() modules loaded for their schemas', async () => {
  const root = project({
    'src/pages/api/users/[id].ts': "import { defineHandler } from 'clarusjs/server'\nexport const PATCH = 1\nexport const GET = 2\n",
    'src/pages/api/plain/[...path].ts': 'export const GET = () => new Response()\n',
    'src/pages/api/helpers.ts': 'export const helper = 1\n',
  })
  const loaded: string[] = []
  const entries = await endpointEntries(root, fromModules(async (file) => {
    loaded.push(file)
    return {
      PATCH: defineHandler({ params: z.object({ id: z.coerce.number() }), body: z.object({ name: z.string() }), response: z.object({ id: z.number() }) }, () => ({ id: 1 })),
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
  const root = project({ 'src/pages/api/x.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\n" })
  const [entry] = await endpointEntries(root, fromModules(async () => ({ POST: defineHandler({ body: noJson, query: broken }, () => null) })))
  const post = entry!.methods[0]!
  expect(post.schemas).toEqual({ body: null, query: null })
  expect(post.notes).toEqual(['query: its JSON Schema failed: cannot', 'body: the schema (old) has no JSON Schema converter'])
})

test('endpointEntries: a module that fails to load keeps its methods, with a note', async () => {
  const root = project({ 'src/pages/api/x.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\n" })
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
  // #1603: the server reads a form body as it reads JSON, so the same schema is listed for the form types too.
  const named = { schema: { type: 'object', properties: { name: { type: 'string' } } } }
  expect(patch.requestBody).toEqual({ required: true, content: { 'application/json': named, 'application/x-www-form-urlencoded': named, 'multipart/form-data': named } })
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

test('#1597 review: a converter that throws a non-Error still falls back to {} with a note', async () => {
  const odd = { '~standard': { ...broken['~standard'], jsonSchema: { input: () => { throw null }, output: () => { throw null } } } }
  const root = project({ 'src/pages/api/x.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\n" })
  const [entry] = await endpointEntries(root, fromModules(async () => ({ POST: defineHandler({ body: odd }, () => null) })))
  expect(entry!.methods[0]!.notes).toEqual(['body: its JSON Schema failed: null'])
})

test('#1597 review: defineHandler() through a namespace import is loaded for its schemas', async () => {
  const root = project({ 'src/pages/api/x.ts': "import * as server from 'clarusjs/server'\nexport const POST = server.defineHandler({}, () => null)\n" })
  const loaded: string[] = []
  await endpointEntries(root, fromModules(async (file) => { loaded.push(file); return {} }))
  expect(loaded).toEqual(['/src/pages/api/x.ts'])
})

test('#1597 review: OpenAPI keeps both routes that map to one path, unique operation ids, $defs as components, and the base as its server', () => {
  const doc = toOpenApi([
    { route: '/api/foo-bar', file: 'a.ts', methods: [{ method: 'GET', params: [], schemas: {} }] },
    { route: '/api/foo_bar', file: 'b.ts', methods: [{ method: 'GET', params: [], schemas: {} }] },
    { route: '/users/[...id]', file: 'c.ts', methods: [{ method: 'POST', params: ['id'], schemas: {} }] },
    { route: '/users/[id]', file: 'd.ts', methods: [{ method: 'GET', params: ['id'], schemas: {
      response: { type: 'object', properties: { tree: { $ref: '#/$defs/Node' } }, $defs: { Node: { type: 'object', properties: { kids: { type: 'array', items: { $ref: '#/$defs/Node' } } } } } },
    } }] },
  ], { title: 'A', version: '1' }, '/docs/') as any
  expect(Object.keys(doc.paths['/users/{id}']).filter((k) => !k.startsWith('x-'))).toEqual(['post', 'get'])
  expect(doc.paths['/users/{id}']['x-clarusjs-note']).toEqual(['/users/[...id] (c.ts) and /users/[id] (d.ts) map to this path'])
  expect([doc.paths['/api/foo-bar'].get.operationId, doc.paths['/api/foo_bar'].get.operationId]).toEqual(['getApiFooBar', 'getApiFooBar2'])
  const schema = doc.paths['/users/{id}'].get.responses['200'].content['application/json'].schema
  expect(schema).toEqual({ type: 'object', properties: { tree: { $ref: '#/components/schemas/Node' } } })
  expect(doc.components.schemas.Node).toEqual({ type: 'object', properties: { kids: { type: 'array', items: { $ref: '#/components/schemas/Node' } } } })
  expect(doc.servers).toEqual([{ url: '/docs' }])
  expect((toOpenApi([], { title: 'A', version: '1' }) as any).servers).toBeUndefined()
})

test('#1597 review: clarusjs/server named in a comment or a string is not an import', async () => {
  const root = project({ 'src/pages/api/x.ts': "// from 'clarusjs/server'\nexport const s = \"from 'clarusjs/server'\"\nexport const GET = () => new Response()\n" })
  const loaded: string[] = []
  await endpointEntries(root, fromModules(async (file) => { loaded.push(file); return {} }))
  expect(loaded).toEqual([])
})

test('#1597 review: a module that throws a non-Error when loaded is noted, not a failed list', async () => {
  const root = project({ 'src/pages/api/x.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\n" })
  const [entry] = await endpointEntries(root, fromModules(async () => { throw null }))
  expect(entry!.methods[0]!.notes).toEqual(["couldn't load the module: null"])
})

test('#1597 review: OpenAPI rewrites only $ref, and two routes with the same method on one path are noted, not overwritten', () => {
  const doc = toOpenApi([
    { route: '/users/[...id]', file: 'c.ts', methods: [{ method: 'GET', params: ['id'], schemas: {} }] },
    { route: '/users/[id]', file: 'd.ts', methods: [{ method: 'GET', params: ['id'], schemas: {
      response: { $defs: { Node: { type: 'object' } }, type: 'object', properties: { '#/$defs/Node': { const: '#/$defs/Node' }, n: { $ref: '#/$defs/Node' } } },
    } }] },
  ], { title: 'A', version: '1' }) as any
  const get = doc.paths['/users/{id}'].get
  expect(get.operationId).toBe('getUsersById')
  expect(get['x-clarusjs-note']).toEqual(['GET /users/[id] (d.ts) maps to this path too, and is left out'])
  expect(doc.paths['/users/{id}'].get.responses['200']).toEqual({ description: 'OK' })
  const doc2 = toOpenApi([{ route: '/x', file: 'x.ts', methods: [{ method: 'GET', params: [], schemas: { response: { $defs: { Node: { type: 'object' } }, type: 'object', properties: { '#/$defs/Node': { const: '#/$defs/Node' }, n: { $ref: '#/$defs/Node' } } } } }] }], { title: 'A', version: '1' }) as any
  expect(doc2.paths['/x'].get.responses['200'].content['application/json'].schema.properties).toEqual({ '#/$defs/Node': { const: '#/$defs/Node' }, n: { $ref: '#/components/schemas/Node' } })
})

test('#1597 review: a converter that throws a value String() can\'t convert still falls back, with a note', async () => {
  const odd = { '~standard': { ...broken['~standard'], jsonSchema: { input: () => { throw Object.create(null) }, output: () => { throw Object.create(null) } } } }
  const root = project({ 'src/pages/api/x.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\n" })
  const [entry] = await endpointEntries(root, fromModules(async () => ({ POST: defineHandler({ body: odd }, () => null) })))
  expect(entry!.methods[0]!.notes).toEqual(['body: its JSON Schema failed: (a value that is not an Error)'])
})

test('#1597 review: an export * endpoint is loaded for its methods; a body schema that takes undefined is an optional requestBody', async () => {
  const root = project({
    'src/pages/api/star.ts': "export * from '../../handlers/star.ts'\n",
    'src/pages/api/opt.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\n",
  })
  const entries = await endpointEntries(root, fromModules(async (file) => (file.endsWith('star.ts')
    ? { GET: () => new Response(), helper: 1 }
    : { POST: defineHandler({ body: z.object({ n: z.number() }).optional() }, () => null) })))
  expect(entries.find((e) => e.route === '/api/star')!.methods).toEqual([{ method: 'GET', params: [], schemas: {} }])
  const doc = toOpenApi(entries, { title: 'A', version: '1' }) as any
  expect(doc.paths['/api/opt'].post.requestBody.required).toBe(false)
  const required = toOpenApi([{ route: '/r', file: 'r.ts', methods: [{ method: 'POST', params: [], schemas: { body: {} } }] }], { title: 'A', version: '1' }) as any
  expect(required.paths['/r'].post.requestBody.required).toBe(true)
})

test('#1602: the build describes a long endpoint list (it goes to the schema process on stdin, not its command line)', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-1602-'))
  mkdirSync(resolve(root, 'src/pages/api'), { recursive: true })
  const name = (i: number) => `endpoint-with-a-long-name-so-the-list-is-big-${String(i).padStart(5, '0')}`
  for (let i = 0; i < 2500; i++) writeFileSync(resolve(root, `src/pages/api/${name(i)}.ts`), "import { defineHandler } from 'clarusjs/server'\nexport const GET = 1\n")
  // A stand-in for the built server: every module answers GET.
  writeFileSync(resolve(root, 'entry.mjs'), 'export const __cl_endpoints = new Proxy({}, { get: () => async () => ({ GET() {} }) })\n')
  const describe = fromBuild(resolve(root, 'entry.mjs'), root)
  expect(Object.keys(await describe(`/src/pages/api/${name(2499)}.ts`, ['GET']))).toEqual(['GET'])
}, 60_000)

test('#1605 review: form types are listed only for a flat object of scalar fields (a form can\'t send an array of one or a nested object)', () => {
  const doc = (body: Record<string, unknown>) => (toOpenApi([{ route: '/r', file: 'r.ts', methods: [{ method: 'POST', params: [], schemas: { body } }] }], { title: 'A', version: '1' }) as any).paths['/r'].post.requestBody.content
  expect(Object.keys(doc({ type: 'object', properties: { name: { type: 'string' }, n: { type: 'number' }, on: { type: 'boolean' } } }))).toEqual(['application/json', 'application/x-www-form-urlencoded', 'multipart/form-data'])
  expect(Object.keys(doc({ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } }))).toEqual(['application/json'])
  expect(Object.keys(doc({ type: 'object', properties: { at: { type: 'object' } } }))).toEqual(['application/json'])
  expect(Object.keys(doc({ type: 'array' }))).toEqual(['application/json'])
  expect(Object.keys(doc({}))).toEqual(['application/json'])
})

test('methodSchemas: dates and bigints (zod) are described as the strings JSON and a query carry them as; a plain z.date() is noted', async () => {
  const { methodSchemas } = await import('../../src/vite/endpoint-manifest.ts')
  const info = methodSchemas(defineHandler({
    query: z.object({ since: z.coerce.date() }),
    body: z.object({ when: z.coerce.date().default(() => new Date(0)), id: z.coerce.bigint().default(5n), at: z.date(), day: z.iso.date() }),
  }, () => new Response()))
  expect((info.schemas.query as any).properties.since).toMatchObject({ type: 'string', format: 'date-time' })
  const body = (info.schemas.body as any).properties
  expect(body.when).toMatchObject({ type: 'string', format: 'date-time', default: '1970-01-01T00:00:00.000Z' })
  expect(body.id).toMatchObject({ type: 'string', pattern: '^-?\\d+$', default: '5' })
  expect(body.at).toMatchObject({ type: 'string', format: 'date-time' })
  expect(body.day).toMatchObject({ type: 'string', format: 'date' })
  expect(info.notes).toEqual(['body.at: a Date can\'t arrive as JSON or in a query; z.coerce.date() or z.iso.datetime() can'])
  expect(() => JSON.stringify(info)).not.toThrow()
})

test('review: a bigint or Date default inside an object or array default is kept, as JSON carries it', async () => {
  const { methodSchemas } = await import('../../src/vite/endpoint-manifest.ts')
  const info = methodSchemas(defineHandler({
    body: z.object({ ids: z.array(z.coerce.bigint()).default([1n, 2n]), range: z.object({ from: z.coerce.date(), max: z.coerce.bigint() }).default({ from: new Date(0), max: 9n }) }),
  }, () => new Response()))
  const body = (info.schemas.body as any).properties
  expect(body.ids.default).toEqual(['1', '2'])
  expect(body.range.default).toEqual({ from: '1970-01-01T00:00:00.000Z', max: '9' })
  expect(() => JSON.stringify(info)).not.toThrow()
})

test('a handler that takes files lists their fields, for the devtools runner to send a form', async () => {
  const root = project({ 'src/pages/api/talks.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\n" })
  const entries = await endpointEntries(root, fromModules(async () => ({
    POST: defineHandler({ body: z.object({ title: z.string() }), files: { video() {}, poster() {} } }, () => null),
  })))
  expect(entries[0]!.methods[0]).toMatchObject({ method: 'POST', files: ['video', 'poster'] })
  // OpenAPI: only multipart, the files as binary fields beside the body's
  const doc = toOpenApi(entries, { title: 'A', version: '1' }) as any
  const content = doc.paths['/api/talks'].post.requestBody.content
  expect(Object.keys(content)).toEqual(['multipart/form-data'])
  expect(content['multipart/form-data'].schema.properties).toMatchObject({ title: { type: 'string' }, video: { type: 'string', format: 'binary' }, poster: { type: 'string', format: 'binary' } })
})

test('review (#1824): the multipart body is the wire: files replace the property they fill, arrays and dotted names included', async () => {
  const root = project({ 'src/pages/api/talks.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\nexport const PUT = 1\n" })
  const stored = z.object({ key: z.string() })
  const entries = await endpointEntries(root, fromModules(async () => ({
    POST: defineHandler({
      body: z.object({ title: z.string(), clips: z.array(stored).min(2), media: z.object({ video: stored }), cover: stored.optional() }),
      files: { clips() {}, 'media.video'() {}, cover() {} },
    }, () => null),
    PUT: defineHandler({ files: { raw() {} } }, () => null),
  })))
  const doc = toOpenApi(entries, { title: 'A', version: '1' }) as any
  const schema = doc.paths['/api/talks'].post.requestBody.content['multipart/form-data'].schema
  expect(schema.properties).toEqual({
    title: { type: 'string' },
    clips: { type: 'array', items: { type: 'string', format: 'binary' } },
    'media.video': { type: 'string', format: 'binary' },
    cover: { type: 'string', format: 'binary' },
  })
  // the stored values' requirements go: the server fills them from the parts
  expect(schema.required).toEqual(['title'])
  // files without a body schema: the handler reads the request itself, so no body is described
  expect(doc.paths['/api/talks'].put.requestBody).toBeUndefined()
})

test('review (#1824): a composed body schema with files describes the files only, and says so', async () => {
  const root = project({ 'src/pages/api/talks.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = 1\n" })
  const entries = await endpointEntries(root, fromModules(async () => ({
    POST: defineHandler({ body: z.object({ title: z.string(), video: z.object({ key: z.string() }) }).or(z.object({ draft: z.literal(true) })), files: { video() {} } }, () => null),
  })))
  const op = (toOpenApi(entries, { title: 'A', version: '1' }) as any).paths['/api/talks'].post
  expect(op.requestBody.content['multipart/form-data'].schema).toEqual({ type: 'object', properties: { video: { type: 'string', format: 'binary' } } })
  expect(op['x-clarusjs-note'].join('\n')).toMatch(/file fields only/)
})

test('#896: toOpenApi leaves fallback out of the operations (OpenAPI has no "any other method") and notes it on the path', () => {
  const doc = toOpenApi([{ route: '/api/proxy', file: 'src/pages/api/proxy.ts', methods: [{ method: 'GET', params: [], schemas: {} }, { method: 'fallback', params: [], schemas: {} }] }] as EndpointEntry[], { title: 't', version: '1' }) as { paths: Record<string, Record<string, unknown>> }
  expect(Object.keys(doc.paths['/api/proxy']!)).toEqual(['get', 'x-clarusjs-note'])
  expect(doc.paths['/api/proxy']!['x-clarusjs-note']).toEqual(['fallback answers the methods not listed here'])
})

// The endpoint manifest (#1595): each endpoint's route, methods, params and, for an endpoint(), its schemas as JSON
// Schema; and the OpenAPI 3.1 document made from it. For the dev server (/__clarusjs/openapi.json, the plugin's
// api.endpoints() for devtools) and the build's openapi option (#1596).

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { exportedMethods } from '../check/endpoint-exports.ts'
import { isEndpointFile } from '../check/route-types.ts'
import { routeFromFile } from '../server/handler.ts'
import { endpointSchemas, type EndpointSchemas, type StandardSchemaV1 } from '../server/endpoint.ts'

type JsonSchema = Record<string, unknown>
type Part = 'params' | 'query' | 'body' | 'response'
/** One endpoint: its route and file, and per method its params and schemas (null: a schema with no JSON Schema). */
export type EndpointEntry = { route: string; file: string; methods: { method: string; params: string[]; schemas: Partial<Record<Part, JsonSchema | null>>; notes?: string[] }[] }

const PARTS: Part[] = ['params', 'query', 'body', 'response']
// ponytail: an endpoint() module is told by its import from clarusjs/server; one made through your own wrapper is
// listed as a plain endpoint (methods and params, no schemas). Load every module to see through wrappers.
const usesEndpoint = (source: string) => /import\s*\{[^}]*\bendpoint\b[^}]*\}\s*from\s*['"]clarusjs\/server['"]/.test(source)
const paramsOf = (route: string) => [...route.matchAll(/\[(?:\[?\.\.\.)?([^\]]+)\]/g)].map((m) => m[1]!)

function jsonOf(schema: StandardSchemaV1, part: Part, notes: string[]): JsonSchema | null {
  const convert = schema['~standard'].jsonSchema
  if (!convert) return notes.push(`${part}: the schema (${schema['~standard'].vendor}) has no JSON Schema converter`), null
  try {
    return (part === 'response' ? convert.output : convert.input)({ target: 'draft-2020-12' })
  } catch (err) {
    return notes.push(`${part}: its JSON Schema failed: ${(err as Error).message}`), null
  }
}

/** Every endpoint under `root`'s src/pages; `load` imports a module (by its /src/… id) only when it uses endpoint(). */
export async function endpointEntries(root: string, load: (file: string) => Promise<Record<string, unknown>>): Promise<EndpointEntry[]> {
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)])) : [])
  const entries: EndpointEntry[] = []
  for (const file of walk(resolve(root, 'src/pages')).map((f) => relative(root, f).replace(/\\/g, '/')).filter(isEndpointFile)) {
    const source = readFileSync(resolve(root, file), 'utf8')
    const methods = exportedMethods(source)
    if (!methods?.length) continue
    const route = routeFromFile(`/${file}`)
    let mod: Record<string, unknown> | undefined
    let failed: string | undefined
    if (usesEndpoint(source)) try { mod = await load(`/${file}`) } catch (err) { failed = `couldn't load the module: ${(err as Error).message}` }
    entries.push({ route, file, methods: methods.map((method) => {
      const notes: string[] = failed ? [failed] : []
      const own: EndpointSchemas = endpointSchemas(mod?.[method]) ?? {}
      const schemas: EndpointEntry['methods'][number]['schemas'] = {}
      for (const part of PARTS) if (own[part]) schemas[part] = jsonOf(own[part]!, part, notes)
      return { method, params: paramsOf(route), schemas, ...(notes.length ? { notes } : {}) }
    }) })
  }
  return entries.sort((a, b) => (a.route < b.route ? -1 : 1))
}

const pascal = (s: string) => s.replace(/(^|[^a-zA-Z0-9]+)([a-zA-Z0-9])/g, (_, __, c: string) => c.toUpperCase())
const PROBLEM = { description: 'Problem details', content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } } }

/** The OpenAPI 3.1 document for `entries`. A schema with no JSON Schema is `{}`, with the reason in `x-clarusjs-note`. */
export function toOpenApi(entries: EndpointEntry[], info: { title: string; version: string }): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const { route, methods } of entries) {
    const segments = route.split('/').filter(Boolean)
    const tag = (segments[0] === 'api' ? segments[1] : segments[0])?.replace(/^\[+\.*|\]+$/g, '') ?? 'root'
    const path = route.replace(/\[+(?:\.\.\.)?([^\]]+)\]+/g, '{$1}')
    const id = segments.map((s) => (s.startsWith('[') ? 'By' + pascal(s.replace(/[[\].]/g, '')) : pascal(s))).join('')
    const item: Record<string, unknown> = (paths[path] = {})
    for (const { method, params, schemas, notes } of methods) {
      const props = (s: JsonSchema | null | undefined) => ((s?.properties ?? {}) as Record<string, JsonSchema>)
      const required = (s: JsonSchema | null | undefined) => ((s?.required ?? []) as string[])
      const parameters = [
        ...params.map((name) => ({ name, in: 'path', required: true, schema: props(schemas.params)[name] ?? { type: 'string' } })),
        ...Object.entries(props(schemas.query)).map(([name, schema]) => ({ name, in: 'query', required: required(schemas.query).includes(name), schema })),
      ]
      const checked = 'params' in schemas || 'query' in schemas || 'body' in schemas
      item[method.toLowerCase()] = {
        operationId: method.toLowerCase() + id,
        tags: [tag],
        ...(parameters.length ? { parameters } : {}),
        ...('body' in schemas ? { requestBody: { required: true, content: { 'application/json': { schema: schemas.body ?? {} } } } } : {}),
        responses: {
          '200': 'response' in schemas ? { description: 'OK', content: { 'application/json': { schema: schemas.response ?? {} } } } : { description: 'OK' },
          ...(checked ? { '400': PROBLEM } : {}),
          ...('body' in schemas ? { '413': PROBLEM } : {}),
        },
        ...(notes?.length ? { 'x-clarusjs-note': notes } : {}),
      }
    }
  }
  return {
    openapi: '3.1.0',
    info,
    paths,
    components: { schemas: { Problem: { type: 'object', properties: {
      type: { type: 'string' }, title: { type: 'string' }, status: { type: 'integer' }, part: { enum: ['params', 'query', 'body'] },
      issues: { type: 'array', items: { type: 'object', properties: { message: { type: 'string' }, path: { type: 'array', items: { type: ['string', 'number'] } } } } },
    } } } },
  }
}

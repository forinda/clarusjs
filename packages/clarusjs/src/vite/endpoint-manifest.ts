// The endpoint manifest (#1595): each endpoint's route, methods, params and, for an endpoint(), its schemas as JSON
// Schema; and the OpenAPI 3.1 document made from it. For the dev server (/__clarusjs/openapi.json, the plugin's
// api.endpoints() for devtools) and the build's openapi option (#1596).

import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { exportedMethods } from '../check/endpoint-exports.ts'
import { isEndpointFile } from '../check/route-types.ts'
import { routeFromFile } from '../server/handler.ts'
import type { StandardSchemaV1 } from '../server/endpoint.ts'

type JsonSchema = Record<string, unknown>
type Part = 'params' | 'query' | 'body' | 'response'
/** One endpoint: its route and file, and per method its params and schemas (null: a schema with no JSON Schema). */
export type EndpointEntry = { route: string; file: string; methods: { method: string; params: string[]; schemas: Partial<Record<Part, JsonSchema | null>>; notes?: string[] }[] }

/** What one method's handler says of itself: its endpoint() schemas as JSON Schema (null: none), and why one is missing. */
export type MethodInfo = { schemas: Partial<Record<Part, JsonSchema | null>>; notes: string[] }

/**
 * An endpoint() handler's schemas as JSON Schema, through Standard JSON Schema (null, with a note, for one without it or
 * whose converter throws); nothing for a plain handler. Self-contained: the build runs its source in another process.
 */
export function methodSchemas(handler: unknown): MethodInfo {
  const own = typeof handler === 'function' ? (handler as unknown as Record<symbol, Partial<Record<string, StandardSchemaV1>>>)[Symbol.for('clarusjs.endpoint')] : undefined
  const schemas: Partial<Record<'params' | 'query' | 'body' | 'response', Record<string, unknown> | null>> = {}
  const notes: string[] = []
  for (const part of ['params', 'query', 'body', 'response'] as const) {
    const schema = own?.[part]
    if (!schema) continue
    const convert = schema['~standard'].jsonSchema
    schemas[part] = null
    if (!convert) { notes.push(`${part}: the schema (${schema['~standard'].vendor}) has no JSON Schema converter`); continue }
    try {
      schemas[part] = (part === 'response' ? convert.output : convert.input)({ target: 'draft-2020-12' })
    } catch (err) {
      notes.push(`${part}: its JSON Schema failed: ${(err as Error).message}`)
    }
  }
  return { schemas, notes }
}

/** How endpointEntries() learns an endpoint() module's schemas: by its /src/… id and the methods it exports. */
export type Describe = (file: string, methods: string[]) => Promise<Record<string, MethodInfo>>

/** Describe through modules `load` imports (the dev server's runner); one that fails is noted on each method. */
export const fromModules = (load: (file: string) => Promise<Record<string, unknown>>): Describe => async (file, methods) => {
  let mod: Record<string, unknown>
  try { mod = await load(file) } catch (err) { return Object.fromEntries(methods.map((m) => [m, { schemas: {}, notes: [`couldn't load the module: ${(err as Error).message}`] }])) }
  return Object.fromEntries(methods.map((m) => [m, methodSchemas(mod[m])]))
}

// ponytail: an endpoint() module is told by its import from clarusjs/server; one made through your own wrapper is
// listed as a plain endpoint (methods and params, no schemas). Describe every module to see through wrappers.
const usesEndpoint = (source: string) => /import\s*\{[^}]*\bendpoint\b[^}]*\}\s*from\s*['"]clarusjs\/server['"]/.test(source)
const paramsOf = (route: string) => [...route.matchAll(/\[(?:\[?\.\.\.)?([^\]]+)\]/g)].map((m) => m[1]!)

/**
 * Describe through the built server (#1596): its endpoint() modules loaded in a fresh Node process, all at once (as
 * prerendering runs it). A module that fails to load fails the build, naming its file.
 */
export function fromBuild(serverEntry: string, root: string): Describe {
  let all: Promise<Record<string, Record<string, MethodInfo>>> | undefined
  const wanted = () => Object.fromEntries(endpointSources(root).filter((e) => usesEndpoint(readFileSync(resolve(root, e.file), 'utf8'))).map((e) => [`/${e.file}`, e.methods]))
  return async (file) => (await (all ??= described(serverEntry, wanted())))[file] ?? {}
}

async function described(serverEntry: string, wanted: Record<string, string[]>): Promise<Record<string, Record<string, MethodInfo>>> {
  const script = `
    import { writeSync } from 'node:fs'
    import { pathToFileURL } from 'node:url'
    const methodSchemas = ${methodSchemas.toString()}
    const [entry, wanted] = process.argv.slice(1)
    const { __cl_endpoints } = await import(pathToFileURL(entry).href)
    const out = {}
    for (const [file, methods] of Object.entries(JSON.parse(wanted))) {
      let mod
      try {
        mod = await __cl_endpoints[file]()
      } catch (err) {
        process.stderr.write(file.slice(1) + ': ' + (err && err.message || err))
        process.exit(1)
      }
      out[file] = Object.fromEntries(methods.map((m) => [m, methodSchemas(mod[m])]))
    }
    writeSync(3, JSON.stringify(out))
  `
  // Its result on its own pipe (fd 3): stdout and stderr are the app's, for its logs.
  const child = spawn(process.execPath, ['--input-type=module', '-e', script, serverEntry, JSON.stringify(wanted)], { stdio: ['ignore', 'inherit', 'pipe', 'pipe'] })
  let stderr = ''
  let result = ''
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d })
  ;(child.stdio[3] as NodeJS.ReadableStream).setEncoding('utf8').on('data', (d: string) => { result += d })
  const status = await new Promise<number | null>((done, fail) => { child.on('error', fail); child.on('close', done) })
  if (status !== 0 || !result) throw new Error(`openapi: ${stderr.trim() || `loading the endpoints failed (exit ${status})`}`)
  return JSON.parse(result) as Record<string, Record<string, MethodInfo>>
}

/** Every endpoint under `root`'s src/pages, read from its source; `describe` is asked only for endpoint() modules. */
export async function endpointEntries(root: string, describe: Describe): Promise<EndpointEntry[]> {
  const entries: EndpointEntry[] = []
  for (const { file, methods } of endpointSources(root)) {
    const route = routeFromFile(`/${file}`)
    const info = usesEndpoint(readFileSync(resolve(root, file), 'utf8')) ? await describe(`/${file}`, methods) : {}
    entries.push({ route, file, methods: methods.map((method) => {
      const { schemas = {}, notes = [] } = info[method] ?? {}
      return { method, params: paramsOf(route), schemas, ...(notes.length ? { notes } : {}) }
    }) })
  }
  return entries.sort((a, b) => (a.route < b.route ? -1 : 1))
}

/** The endpoint files under src/pages (relative, forward slashes) that export a method, with those methods. */
export function endpointSources(root: string): { file: string; methods: string[] }[] {
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)])) : [])
  return walk(resolve(root, 'src/pages')).map((f) => relative(root, f).replace(/\\/g, '/')).filter(isEndpointFile)
    .map((file) => ({ file, methods: exportedMethods(readFileSync(resolve(root, file), 'utf8')) ?? [] })).filter((e) => e.methods.length)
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

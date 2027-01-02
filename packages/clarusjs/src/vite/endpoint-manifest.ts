// The endpoint manifest (#1595): each endpoint's route, methods, params and, for a defineHandler(), its schemas as JSON
// Schema; and the OpenAPI 3.1 document made from it. For the dev server (/__clarusjs/openapi.json, the plugin's
// api.endpoints() for devtools) and the build's api.openapi option (#1596).

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { relative, resolve } from 'node:path'
import { importsFrom } from '../check/endpoint-exports.ts'
import { isEndpointFile, methodsOf } from '../check/route-types.ts'
import { routeFromFile } from '../server/handler.ts'
import { PAGES, type Folder } from '../server/folders.ts'
import type { StandardSchemaV1 } from '../server/endpoint.ts'

const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'fallback']
type JsonSchema = Record<string, unknown>
type Part = 'params' | 'query' | 'body' | 'response'
/** One endpoint: its route and file, and per method its params and schemas (null: a schema with no JSON Schema). */
export type EndpointEntry = { route: string; file: string; methods: { method: string; params: string[]; schemas: Partial<Record<Part, JsonSchema | null>>; bodyOptional?: true; files?: string[]; notes?: string[] }[] }

/**
 * What one method's handler says of itself: its defineHandler() schemas as JSON Schema (null: none), the fields its
 * `files` handlers take (a multipart body), and why a schema is missing.
 */
export type MethodInfo = { schemas: Partial<Record<Part, JsonSchema | null>>; bodyOptional?: true; files?: string[]; notes: string[] }

/**
 * A defineHandler() handler's schemas as JSON Schema, through Standard JSON Schema (null, with a note, for one without it or
 * whose converter throws); nothing for a plain handler. Self-contained: the build runs its source in another process.
 */
export function methodSchemas(handler: unknown): MethodInfo {
  const own = typeof handler === 'function' ? (handler as unknown as Record<symbol, Partial<Record<string, StandardSchemaV1>>>)[Symbol.for('clarusjs.endpoint')] : undefined
  const schemas: Partial<Record<'params' | 'query' | 'body' | 'response', Record<string, unknown> | null>> = {}
  const notes: string[] = []
  let bodyOptional: true | undefined
  // Zod (libraryOptions): a Date or bigint as the string JSON carries it; z.date()/z.bigint() noted. Kept inside: the
  // build inlines this function. ponytail: zod only; map another library's options here if one needs it.
  const zodOptions = (part: string, notes: string[]) => ({
    unrepresentable: 'any',
    override: ({ zodSchema, jsonSchema, path }: { zodSchema: { _zod: { def: { type: string; coerce?: boolean; defaultValue?: unknown } } }; jsonSchema: Record<string, unknown>; path: (string | number)[] }) => {
      const { type, coerce } = zodSchema._zod.def
      if (type === 'date') Object.assign(jsonSchema, { type: 'string', format: 'date-time' })
      if (type === 'bigint') Object.assign(jsonSchema, { type: 'string', pattern: '^-?\\d+$' })
      if ((type === 'date' || type === 'bigint') && !coerce && part !== 'response') {
        const at = [part, ...path.filter((k) => k !== 'properties' && k !== 'items')].join('.')
        notes.push(`${at}: a ${type === 'date' ? 'Date' : 'bigint'} can't arrive as JSON or in a query; ${type === 'date' ? 'z.coerce.date() or z.iso.datetime()' : 'z.coerce.bigint()'} can`)
      }
      // zod drops a default holding a bigint (at any depth): read it from the definition, as JSON carries it
      const json = (v: unknown): unknown => typeof v === 'bigint' ? String(v) : v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.map(json)
        : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, json(x)])) : v
      const d = type === 'default' ? zodSchema._zod.def.defaultValue : jsonSchema.default
      if (d !== undefined) jsonSchema.default = json(d)
    },
  })
  for (const part of ['params', 'query', 'body', 'response'] as const) {
    const schema = own?.[part]
    if (!schema) continue
    if (part === 'body') {
      // A body schema that takes undefined (no body sent) makes the request body optional; an async check isn't waited for.
      try {
        const probe = schema['~standard'].validate(undefined) as { issues?: unknown } | Promise<unknown>
        if (probe instanceof Promise) probe.catch(() => {})
        else if (!probe.issues) bodyOptional = true
      } catch {}
    }
    const convert = schema['~standard'].jsonSchema
    schemas[part] = null
    if (!convert) { notes.push(`${part}: the schema (${schema['~standard'].vendor}) has no JSON Schema converter`); continue }
    try {
      const lib = schema['~standard'].vendor === 'zod' ? { libraryOptions: zodOptions(part, notes) } : {}
      schemas[part] = (part === 'response' ? convert.output : convert.input)({ target: 'draft-2020-12', ...lib })
    } catch (err) {
      let why = '(a value that is not an Error)' // String() throws for some (Object.create(null))
      try { why = err instanceof Error ? err.message : String(err) } catch {}
      notes.push(`${part}: its JSON Schema failed: ${why}`)
    }
  }
  const files = own?.files && typeof own.files === 'object' ? Object.keys(own.files) : []
  return { schemas, ...(bodyOptional ? { bodyOptional } : {}), ...(files.length ? { files } : {}), notes }
}

/** How endpointEntries() learns a defineHandler() module's schemas: by its /src/… id and the methods it exports. */
export type Describe = (file: string, methods: string[] | null) => Promise<Record<string, MethodInfo>>

/** Describe through modules `load` imports (the dev server's runner); one that fails is noted on each method. */
export const fromModules = (load: (file: string) => Promise<Record<string, unknown>>): Describe => async (file, methods) => {
  let mod: Record<string, unknown>
  try { mod = await load(file) } catch (err) {
    let why = '(a value that is not an Error)'
    try { why = err instanceof Error ? err.message : String(err) } catch {}
    return Object.fromEntries((methods ?? []).map((m) => [m, { schemas: {}, notes: [`couldn't load the module: ${why}`] }]))
  }
  return Object.fromEntries((methods ?? Object.keys(mod).filter((k) => METHODS.includes(k))).map((m) => [m, methodSchemas(mod[m])]))
}

// ponytail: a defineHandler() module is told by its import from clarusjs/server (named or namespace; a module importing
// only other things from there is loaded for nothing); one made through your own wrapper is listed as a plain endpoint
// (methods and params, no schemas). Describe every module to see through wrappers.
const usesEndpoint = (source: string) => importsFrom(source, 'clarusjs/server')
// The body types defineHandler() reads (#1603): a form's fields are checked by the same schema as JSON. Listed only for a
// flat object of scalar fields: a form field is a string (an array of one arrives as one string), and it has no nesting.
const SCALAR = new Set(['string', 'number', 'integer', 'boolean'])
const formable = (schema: JsonSchema) => schema.type === 'object' && typeof schema.properties === 'object' && schema.properties !== null
  && Object.values(schema.properties as Record<string, JsonSchema>).every((p) => [p.type].flat().every((t) => SCALAR.has(t as string) || t === 'null'))
const bodyContent = (schema: JsonSchema) => Object.fromEntries(['application/json', ...(formable(schema) ? ['application/x-www-form-urlencoded', 'multipart/form-data'] : [])].map((type) => [type, { schema }]))
// A handler with files takes only multipart/form-data. On the wire a file field is a part named as the field
// (media.video, dotted), its value whatever the field's handler returns: so each file field replaces the body schema's
// property it fills (the top one, for a dotted name; an array of files where the property is an array), and that
// property's requirement goes. A composed schema (allOf, anyOf, $ref) isn't rewritten: only the files are described.
const multipartContent = (schema: JsonSchema, files: string[]): { content: Record<string, unknown>; note?: string } => {
  const s = schema as { properties?: Record<string, { type?: unknown }>; required?: string[]; allOf?: unknown; anyOf?: unknown; oneOf?: unknown; $ref?: unknown }
  const binary = (name: string) => (s.properties?.[name]?.type === 'array' && !name.includes('.') ? { type: 'array', items: { type: 'string', format: 'binary' } } : { type: 'string', format: 'binary' })
  const filed = Object.fromEntries(files.map((f) => [f, binary(f)]))
  if (s.allOf || s.anyOf || s.oneOf || s.$ref) {
    return { content: { 'multipart/form-data': { schema: { type: 'object', properties: filed } } }, note: "body: multipart lists the file fields only; the body schema's other fields aren't described there (a composed schema)" }
  }
  const taken = new Set(files.map((f) => f.split('.')[0]!))
  const rest = Object.fromEntries(Object.entries(s.properties ?? {}).filter(([name]) => !taken.has(name)))
  const required = (s.required ?? []).filter((name) => !taken.has(name))
  return { content: { 'multipart/form-data': { schema: { ...schema, type: 'object', properties: { ...rest, ...filed }, ...(required.length ? { required } : { required: undefined }) } } } }
}
const paramsOf = (route: string) => [...route.matchAll(/\[(?:\[?\.\.\.)?([^\]]+)\]/g)].map((m) => m[1]!)

/**
 * Describe through the built server (#1596): its defineHandler() modules loaded in a fresh Node process, all at once (as
 * prerendering runs it). A module that fails to load fails the build, naming its file.
 */
export function fromBuild(serverEntry: string, root: string, folders: Folder[] = PAGES): Describe {
  let all: Promise<Record<string, Record<string, MethodInfo>>> | undefined
  const wanted = () => Object.fromEntries(endpointSources(root, folders).filter((e) => !e.methods || usesEndpoint(readFileSync(resolve(root, e.file), 'utf8'))).map((e) => [`/${e.file}`, e.methods]))
  return async (file) => (await (all ??= described(serverEntry, wanted())))[file] ?? {}
}

async function described(serverEntry: string, wanted: Record<string, string[] | null>): Promise<Record<string, Record<string, MethodInfo>>> {
  const script = `
    import { readFileSync, writeSync } from 'node:fs'
    import { pathToFileURL } from 'node:url'
    const methodSchemas = ${methodSchemas.toString()}
    const entry = process.argv[2]
    const wanted = readFileSync(0, 'utf8')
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
      out[file] = Object.fromEntries((methods ?? Object.keys(mod).filter((k) => ${JSON.stringify(METHODS)}.includes(k))).map((m) => [m, methodSchemas(mod[m])]))
    }
    writeSync(3, JSON.stringify(out))
    process.exit(0) // a module's timer or open handle must not hold the build
  `
  // The endpoint list on stdin (a command line has a length limit, #1602); the result on its own pipe (fd 3): stdout and
  // stderr are the app's, for its logs. ponytail: methodSchemas goes as its source, so this module must stay unbundled
  // (or methodSchemas self-contained).
  // The script from a file, not -e (#2226): -e adds Node's built-in modules (path, fs…) as globals, which the modules
  // it loads would see and the server's don't
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-endpoints-'))
  const file = resolve(dir, 'describe.mjs')
  writeFileSync(file, script)
  try {
    return await run(file, serverEntry, wanted)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function run(file: string, serverEntry: string, wanted: Record<string, string[] | null>): Promise<Record<string, Record<string, MethodInfo>>> {
  const child = spawn(process.execPath, [file, serverEntry], { stdio: ['pipe', 'inherit', 'pipe', 'pipe'] })
  child.stdin!.on('error', () => {}).end(JSON.stringify(wanted)) // a child that died early is reported by its exit
  let stderr = ''
  let result = ''
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d })
  ;(child.stdio[3] as NodeJS.ReadableStream).setEncoding('utf8').on('data', (d: string) => { result += d })
  const status = await new Promise<number | null>((done, fail) => { child.on('error', fail); child.on('close', done) })
  if (status !== 0 || !result) throw new Error(`openapi: ${stderr.trim() || `loading the endpoints failed (exit ${status})`}`)
  return JSON.parse(result) as Record<string, Record<string, MethodInfo>>
}

/** Every endpoint in `root`'s route folders, read from its source; `describe` is asked only for defineHandler() modules. */
export async function endpointEntries(root: string, describe: Describe, folders: Folder[] = PAGES): Promise<EndpointEntry[]> {
  const entries: EndpointEntry[] = []
  for (const { file, methods } of endpointSources(root, folders)) {
    const route = routeFromFile(`/${file}`, folders)
    // An export * module's methods are known only by loading it (as the server does).
    const info = !methods || usesEndpoint(readFileSync(resolve(root, file), 'utf8')) ? await describe(`/${file}`, methods) : {}
    entries.push({ route, file, methods: (methods ?? Object.keys(info)).map((method) => {
      const { schemas = {}, bodyOptional, files = [], notes = [] } = info[method] ?? {}
      return { method, params: paramsOf(route), schemas, ...(bodyOptional ? { bodyOptional } : {}), ...(files.length ? { files } : {}), ...(notes.length ? { notes } : {}) }
    }) })
  }
  return entries.sort((a, b) => (a.route < b.route ? -1 : 1))
}

/** The endpoint files in the route folders (relative, forward slashes) that export a method, with those methods (null: export *, known by loading it). */
export function endpointSources(root: string, folders: Folder[] = PAGES): { file: string; methods: string[] | null }[] {
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)])) : [])
  return folders.flatMap((f) => walk(resolve(root, f.dir))).map((f) => relative(root, f).replace(/\\/g, '/')).filter((f) => isEndpointFile(f, folders))
    .map((file) => ({ file, methods: methodsOf(resolve(root, file)) })).filter((e) => e.methods?.length !== 0)
}

// A schema's $defs become components (named as they were, a clash numbered), with the #/$defs/ refs to them.
// ponytail: the same $defs in two schemas are kept twice (Node, Node2); compare them to share one.
function hoist(schema: JsonSchema | null | undefined, components: Record<string, JsonSchema>): JsonSchema | null | undefined {
  if (!schema?.$defs) return schema
  const { $defs, ...rest } = schema as JsonSchema & { $defs: Record<string, JsonSchema> }
  const names: Record<string, string> = {}
  for (const name of Object.keys($defs)) {
    let n = name
    for (let i = 2; n in components || n === 'Problem' || Object.values(names).includes(n); i++) n = `${name}${i}`
    names[name] = n
  }
  // Only $ref values: a const, enum, default or property name that reads #/$defs/… is data.
  const rebase = <T>(x: T): T => (Array.isArray(x) ? x.map(rebase) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => {
    const n = k === '$ref' && typeof v === 'string' && v.startsWith('#/$defs/') ? names[v.slice(8)] : undefined
    return [k, n ? `#/components/schemas/${n}` : rebase(v)]
  })) : x) as T
  for (const [name, def] of Object.entries($defs)) components[names[name]!] = rebase(def)
  return rebase(rest)
}

const pascal = (s: string) => s.replace(/(^|[^a-zA-Z0-9]+)([a-zA-Z0-9])/g, (_, __, c: string) => c.toUpperCase())
const PROBLEM = { description: 'Problem details', content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } } }

/**
 * The OpenAPI 3.1 document for `entries`. A schema with no JSON Schema is `{}`, with the reason in `x-clarusjs-note`;
 * under a `base` (the site's), that is its server.
 */
export function toOpenApi(entries: EndpointEntry[], info: { title: string; version: string }, base = '/'): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {}
  const components: Record<string, JsonSchema> = {}
  const ids = new Set<string>()
  const sources: Record<string, string> = {} // path → the routes that map to it, for a note when there are two
  for (const { route, file, methods } of entries) {
    const segments = route.split('/').filter(Boolean)
    const tag = (segments[0] === 'api' ? segments[1] : segments[0])?.replace(/^\[+\.*|\]+$/g, '') ?? 'root'
    const path = route.replace(/\[+(?:\.\.\.)?([^\]]+)\]+/g, '{$1}')
    const id = segments.map((s) => (s.startsWith('[') ? 'By' + pascal(s.replace(/[[\].]/g, '')) : pascal(s))).join('')
    const item: Record<string, unknown> = (paths[path] ??= {}) // [id] and [...id] are both /{id}
    if (sources[path]) item['x-clarusjs-note'] = [`${sources[path]} and ${route} (${file}) map to this path`]
    sources[path] = sources[path] ? `${sources[path]}, ${route} (${file})` : `${route} (${file})`
    for (const { method, params, schemas: own, bodyOptional, files, notes } of methods) {
      // fallback (#896) answers any other method: OpenAPI has no operation for that, so a note on the path says so
      if (method === 'fallback') {
        ;((item['x-clarusjs-note'] ??= []) as string[]).push('fallback answers the methods not listed here')
        continue
      }
      const taken = item[method.toLowerCase()] as { 'x-clarusjs-note'?: string[] } | undefined
      if (taken) { (taken['x-clarusjs-note'] ??= []).push(`${method} ${route} (${file}) maps to this path too, and is left out`); continue }
      const schemas = Object.fromEntries(Object.entries(own).map(([part, s]) => [part, hoist(s, components)])) as typeof own
      let operationId = method.toLowerCase() + id
      for (let i = 2; ids.has(operationId); i++) operationId = method.toLowerCase() + id + i // foo-bar, foo_bar
      ids.add(operationId)
      const props = (s: JsonSchema | null | undefined) => ((s?.properties ?? {}) as Record<string, JsonSchema>)
      const required = (s: JsonSchema | null | undefined) => ((s?.required ?? []) as string[])
      const parameters = [
        ...params.map((name) => ({ name, in: 'path', required: true, schema: props(schemas.params)[name] ?? { type: 'string' } })),
        ...Object.entries(props(schemas.query)).map(([name, schema]) => ({ name, in: 'query', required: required(schemas.query).includes(name), schema })),
      ]
      const checked = 'params' in schemas || 'query' in schemas || 'body' in schemas
      const multipart = files?.length && 'body' in schemas ? multipartContent(schemas.body ?? {}, files) : undefined
      const allNotes = [...(notes ?? []), ...(multipart?.note ? [multipart.note] : [])]
      item[method.toLowerCase()] = {
        operationId,
        tags: [tag],
        ...(parameters.length ? { parameters } : {}),
        // files without a body schema: defineHandler() leaves the body to the handler, so none is described
        ...('body' in schemas ? { requestBody: { required: !bodyOptional, content: multipart ? multipart.content : bodyContent(schemas.body ?? {}) } } : {}),
        responses: {
          '200': 'response' in schemas ? { description: 'OK', content: { 'application/json': { schema: schemas.response ?? {} } } } : { description: 'OK' },
          ...(checked ? { '400': PROBLEM } : {}),
          ...('body' in schemas ? { '413': PROBLEM } : {}),
        },
        ...(allNotes.length ? { 'x-clarusjs-note': allNotes } : {}),
      }
    }
  }
  return {
    openapi: '3.1.0',
    info,
    ...(base.startsWith('/') && base !== '/' ? { servers: [{ url: base.replace(/\/$/, '') }] } : {}),
    paths,
    components: { schemas: { ...components, Problem: { type: 'object', properties: {
      type: { type: 'string' }, title: { type: 'string' }, status: { type: 'integer' }, part: { enum: ['params', 'query', 'body'] },
      issues: { type: 'array', items: { type: 'object', properties: { message: { type: 'string' }, path: { type: 'array', items: { type: ['string', 'number'] } } } } },
    } } } },
  }
}

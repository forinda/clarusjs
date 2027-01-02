// defineHandler(schemas, handler) (#1593): an endpoint's params, query and body validated and parsed with Standard Schemas
// before its handler runs, the handler typed from them, and its returned data sent as JSON. It returns a plain
// RequestHandler, so method dispatch, HEAD, 405, the cross-site write check, guards and handle() are unchanged. The
// schemas stay on the handler (endpointSchemas) for the dev manifest and OpenAPI; its I/O types for the client's api().

import { MALFORMED, parts } from './multipart.ts'
import { SITE_LIMIT } from './body-limit.ts'
import type { GuardContext, RequestHandler } from './handler.ts'

type StandardPath = ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>
type StandardResult<T> = { readonly value: T; readonly issues?: undefined } | { readonly issues: ReadonlyArray<{ readonly message: string; readonly path?: StandardPath | undefined }> }

/**
 * A Standard Schema (https://standardschema.dev): Zod, Valibot, ArkType… with its input and output types, and, where
 * the library has it, Standard JSON Schema's converters (for OpenAPI). Declared here, so there's no dependency.
 * @stability stable
 * @see https://clarusjs.com/reference/server#definehandler
 */
export type StandardSchemaV1<I = unknown, O = I> = {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    validate(value: unknown): StandardResult<O> | Promise<StandardResult<O>>
    // `| undefined` as the spec writes them, so a library's schema fits under exactOptionalPropertyTypes (#2189)
    readonly types?: { readonly input: I; readonly output: O } | undefined
    readonly jsonSchema?: { input(options: { target: string }): Record<string, unknown>; output(options: { target: string }): Record<string, unknown> } | undefined
  }
}
/**
 * What a schema accepts.
 * @stability stable
 * @see https://clarusjs.com/reference/server#definehandler
 */
export type InferInput<S> = S extends { readonly '~standard': { readonly types?: infer T } } ? NonNullable<T> extends { readonly input: infer I } ? I : unknown : unknown
/**
 * What a schema gives back once valid.
 * @stability stable
 * @see https://clarusjs.com/reference/server#definehandler
 */
export type InferOutput<S> = S extends { readonly '~standard': { readonly types?: infer T } } ? NonNullable<T> extends { readonly output: infer O } ? O : unknown : unknown

/**
 * `defineHandler()`'s schemas, each optional: `params` (the route's), `query`, `body` (JSON or form data, by Content-Type),
 * `response` (documents what the handler returns, not checked at runtime), and `bodyLimit` in bytes (1 MB).
 * @stability stable
 * @see https://clarusjs.com/reference/server#definehandler
 */
export type EndpointSchemas = { params?: StandardSchemaV1; query?: StandardSchemaV1; body?: StandardSchemaV1; response?: StandardSchemaV1; bodyLimit?: number; files?: FileHandlers }

/**
 * A file of a multipart body as it arrives (`defineHandler({ files })`): its field's name, the file's name and type,
 * and its bytes to read once from `stream`.
 * @stability stable
 * @see https://clarusjs.com/reference/server#files
 */
export type FilePart = { field: string; filename: string; type: string; stream: ReadableStream<Uint8Array> }
/**
 * `defineHandler()`'s `files`: a handler per file field, each given the field's files as they arrive, before the rest
 * of a multipart body is read, to send them somewhere (disk, object storage) instead of memory. What one returns is
 * the field's value in the body the schema checks (undefined: left out); a Response answers the request at once, the
 * rest of the body unread. Only the fields named here take files, and only a handler gives them a value: a text field
 * at or under one of these names, or a file for another field, is refused (400), and so is a body that isn't
 * multipart (415). A file input left empty never reaches its handler.
 * @example
 * ```ts
 * // src/pages/api/talks.ts
 * import { defineHandler, fail } from 'clarusjs/server'
 * import { z } from 'zod'
 *
 * export const POST = defineHandler({
 *   body: z.object({ title: z.string(), video: z.object({ key: z.string() }) }),
 *   bodyLimit: 2 * 1024 ** 3,
 *   files: {
 *     async video({ type, stream }) {
 *       if (!type.startsWith('video/')) return fail(415, { errors: { video: 'Upload a video' } })
 *       return { key: await storage.put(stream) }
 *     },
 *   },
 * }, ({ body }) => talks.add(body))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#files
 */
export type FileHandlers = Record<string, (file: FilePart) => unknown>

/**
 * A route's params: each a string, an optional catch-all's maybe missing.
 * @stability stable
 * @see https://clarusjs.com/reference/server#types
 */
export type RouteParams = Record<string, string | undefined>

/**
 * What a `defineHandler()` handler gets: the request's context with `params`, `query` and `body` parsed by their schemas
 * (without one: the route's params as strings, the query's values as strings or arrays of them, no body). `P`: the
 * route's params without a schema, as a route's `./$types` gives them (`Context` there, #1725).
 * @stability stable
 * @see https://clarusjs.com/reference/server#definehandler
 */
export type EndpointContext<S extends EndpointSchemas, P extends RouteParams = Record<string, string>> = Omit<GuardContext, 'params'> & {
  params: S extends { params: infer P extends StandardSchemaV1 } ? InferOutput<P> : P
  query: S extends { query: infer Q extends StandardSchemaV1 } ? InferOutput<Q> : Record<string, string | string[]>
  body: S extends { body: infer B extends StandardSchemaV1 } ? InferOutput<B> : undefined
}

/**
 * A handler made by `defineHandler()`: a `RequestHandler` whose type also carries its schemas and what it returns, for the
 * client's typed `api()`.
 * @stability stable
 * @see https://clarusjs.com/reference/server#definehandler
 */
export type Endpoint<S extends EndpointSchemas, R> = RequestHandler & { readonly ' io'?: { readonly schemas: S; readonly returns: R } }

// Query and params arrive as strings: their schemas must accept them (a string or string enum, strings for a repeated
// query key, or anything, as coercing schemas often declare). One that can't (z.number()) is a type error here.
type TakesStrings<I> = unknown extends I ? true
  : I extends object ? (false extends { [K in keyof I]-?: unknown extends I[K] ? true : [Extract<I[K], string | readonly string[]>] extends [never] ? false : true }[keyof I] ? false : true)
  : false
type StringInputs<S> =
  & (S extends { query: infer Q } ? TakesStrings<InferInput<Q>> extends true ? unknown : { query: 'a query schema must accept strings (coerce: z.coerce.number())' } : unknown)
  & (S extends { params: infer P } ? TakesStrings<InferInput<P>> extends true ? unknown : { params: 'a params schema must accept strings (coerce: z.coerce.number())' } : unknown)

type Returns<T> = T | Promise<T>

/** @internal The default body limit, in bytes. */
export const DEFAULT_BODY_LIMIT = 1024 * 1024
const KEY = Symbol.for('clarusjs.endpoint')

/** @internal A `defineHandler()` handler's schemas (undefined for any other function). */
export const endpointSchemas = (fn: unknown): EndpointSchemas | undefined => (typeof fn === 'function' ? (fn as unknown as Record<symbol, EndpointSchemas>)[KEY] : undefined)

type Issue = { message: string; path: PropertyKey[] }
/** An RFC 9457 problem details answer. @internal */
export const problem = (status: number, title: string, extra: object = {}) =>
  new Response(JSON.stringify({ type: 'about:blank', title, status, ...extra }), { status, headers: { 'content-type': 'application/problem+json' } })
const invalid = (part: string, issues: Issue[]) => problem(400, 'Invalid request', { part, issues })

/**
 * What a failed form post gives the page it renders again (#1754): the values sent, and the errors by dotted path.
 * `values` are as the visitor sent them, unchecked: say what you expect with `Values` (`posted as Posted<Partial<Signup>> | undefined`).
 * @stability stable
 * @see https://clarusjs.com/reference/server#fail
 */
export type Posted<Values = unknown> = { values: Values; errors: Record<string, string> }
/** @internal fail()'s mark on its answer: a server page renders again with it. */
export const FAILED = Symbol.for('clarusjs.fail')
const mark = (response: Response, posted: Posted) => Object.assign(response, { [FAILED]: posted })

/**
 * A form post that didn't go through (#1754), from a server page's `POST` (in its `.load.ts`): the page renders again
 * at `status`, its `load()` given `posted` (`values`, `errors` by dotted path), so a form without JavaScript comes back
 * filled in, each error by its field. From an endpoint, a `fetch()` gets `application/problem+json` with the errors.
 * @example
 * ```ts
 * export const POST = defineHandler({ body: signupSchema }, async ({ body }) => {
 *   if (await users.has(body.email)) return fail(409, { values: body, errors: { email: 'That email has an account' } })
 *   await users.add(body)
 *   return redirect('/welcome', 303)
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/forms-without-js#errors-on-the-page
 */
export function fail(status: number, posted: { values?: unknown; errors?: Record<string, string> }): Response {
  // An error status (#1975), as error() takes: a 200 would read as success, and new Response() throws on others
  if (!Number.isInteger(status) || status < 400 || status > 599) throw new RangeError(`fail(${status}): the status must be a whole number from 400 to 599 (400, 409, 422…)`)
  const errors = posted.errors ?? {}
  return mark(problem(status, 'Invalid request', { errors }), { values: posted.values ?? {}, errors })
}

async function check(schema: StandardSchemaV1, value: unknown): Promise<{ value: unknown; issues?: undefined } | { issues: Issue[] }> {
  const r = await schema['~standard'].validate(value)
  if (!r.issues) return { value: r.value }
  return { issues: r.issues.map((i) => ({ message: i.message, path: (i.path ?? []).map((p) => (typeof p === 'object' ? p.key : p)).map((p) => (typeof p === 'symbol' ? String(p) : p)) })) }
}

// A key once: its value; repeated: all of them, in order.
function entries(pairs: Iterable<[string, FormDataEntryValue]>): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null) // ?constructor=x is a key, not Object's own member
  for (const [k, v] of pairs) { const o = out[k]; if (Array.isArray(o)) o.push(v); else out[k] = o === undefined ? v : [o, v] }
  return out
}

// #2128: a field a form or query string sends once, where the schema declares an array (one ticked box of a list),
// as a one-item array; two or more are an array already (entries()). Read from the schema's JSON Schema, once per
// schema; a schema without one, or a union (string or array), is left as sent. JSON bodies are taken as sent.
type Shape = { type?: unknown; items?: unknown; properties?: Record<string, unknown> }
const shapes = new WeakMap<object, Shape | null>()
function shapeOf(schema: StandardSchemaV1): Shape | null {
  let shape = shapes.get(schema)
  if (shape === undefined) {
    shape = null
    try {
      const lib = schema['~standard'].vendor === 'zod' ? { libraryOptions: { unrepresentable: 'any' } } : {}
      shape = (schema['~standard'].jsonSchema?.input({ target: 'draft-2020-12', ...lib }) as Shape | undefined) ?? null
    } catch {} // a schema JSON Schema can't describe is left as sent
    shapes.set(schema, shape)
  }
  return shape
}
function listed(shape: unknown, value: unknown): unknown {
  if (!shape || typeof shape !== 'object' || value === undefined) return value
  const { type, items, properties } = shape as Shape
  // A nested object (rows.1 alone: indices with a gap) is not one row: left as sent, for the schema to refuse
  if (type === 'array') return box(value) ? value : (Array.isArray(value) ? value : [value]).map((v) => listed(items, v))
  if (type === 'object' && properties && box(value)) for (const k of Object.keys(properties)) if (Object.hasOwn(value, k)) value[k] = listed(properties[k], value[k])
  return value
}

// A form's dotted names as nested data (#1754): a bound field is named by its path (rows.0.name), so a form posted
// before JavaScript, or without it, arrives as the data its fields edit. Objects keyed 0 to n-1 become arrays (only from
// the keys sent: rows.99999999 is an object's key, never a long array), the whole body too. A name stays as sent when it
// collides with another (a and a.b, a.b and a.b.c: both, in any order), has an empty part, a part that could reach a
// prototype, or more than 32 parts.
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype'])
const box = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === null
function nested(flat: Record<string, unknown>): Record<string, unknown> | unknown[] {
  const out: Record<string, unknown> = Object.create(null)
  const keys = Object.keys(flat)
  // Every name's leading parts (a and a.b for a.b.c): a name among them is the start of another. At most 32 parts
  // each (a deeper name stays flat anyway), split no further: a name of many dots costs no more than one of 33 parts.
  const starts = new Set<string>()
  for (const k of keys) for (let i = 1, lead = k.split('.', 33); i < lead.length; i++) starts.add(lead.slice(0, i).join('.'))
  for (const k of keys) if (!k.includes('.')) out[k] = flat[k]
  for (const k of keys) {
    if (!k.includes('.')) continue
    const parts = k.split('.', 33)
    let o: Record<string, unknown> | undefined = out
    if (parts.length > 32 || starts.has(k) || parts.some((p, i) => !p || UNSAFE.has(p) || (i && flat[parts.slice(0, i).join('.')] !== undefined))) o = undefined
    for (let i = 0; o && i < parts.length - 1; i++) {
      const next: unknown = o[parts[i]!]
      o = next === undefined ? (o[parts[i]!] = Object.create(null) as Record<string, unknown>) : box(next) ? next : undefined
    }
    if (o && o[parts.at(-1)!] === undefined) o[parts.at(-1)!] = flat[k]
    else out[k] = flat[k]
  }
  const arrays = (v: unknown): unknown => {
    if (!box(v)) return v
    const ks = Object.keys(v)
    for (const k of ks) v[k] = arrays(v[k])
    return ks.length && ks.every((k, i) => k === String(i)) ? ks.map((k) => v[k]) : v
  }
  return arrays(out) as Record<string, unknown> | unknown[]
}

const TOO_LARGE = Symbol()
const LIMIT = Symbol.for('clarusjs.body-limit')
const tooLarge = (err: unknown) => (err as Record<symbol, unknown> | null)?.[LIMIT] === true
// The body as it arrives, counted (#1614: never collected or copied here): past the limit it fails with the error the
// Node adapter marks for its own limit, so both read as TOO_LARGE. A Content-Length over the limit is refused unread.
function counted(request: Request, limit: number): { read: Response; over(): boolean } | typeof TOO_LARGE {
  if (Number(request.headers.get('content-length')) > limit) return TOO_LARGE
  let total = 0
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      total += chunk.length
      if (total > limit) controller.error(Object.assign(new RangeError('body too large'), { [LIMIT]: true }))
      else controller.enqueue(chunk)
    },
  }))
  // over(): a parser on another runtime may wrap the error, so whether the limit was passed is kept too.
  return { read: new Response(body ?? null, { headers: { 'content-type': request.headers.get('content-type') ?? '' } }), over: () => total > limit }
}

/**
 * An endpoint whose params, query and body are validated and parsed by Standard Schemas (Zod, Valibot, ArkType…)
 * before `handler` runs, which gets them typed. A request that fails answers 400 `application/problem+json` naming the
 * part (`params`, `query`, `body`) and its issues; a body over `bodyLimit` (1 MB) answers 413. The body is read by
 * Content-Type: JSON, or form data (a repeated key's values as an array, files as `File`); a GET or HEAD has none.
 * Return a `Response`, or data to send as JSON (nothing: 204). Query and params schemas must accept strings. Without
 * schemas, `defineHandler(handler)` checks nothing, and still types its data for `api()`.
 * @example
 * ```ts
 * // src/pages/api/users/[id].ts
 * import { defineHandler } from 'clarusjs/server'
 * import { z } from 'zod'
 *
 * export const PATCH = defineHandler({
 *   params: z.object({ id: z.coerce.number() }),
 *   body: z.object({ name: z.string() }),
 * }, async ({ params, body }) => ({ user: await rename(params.id, body.name) }))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#definehandler
 */
export function defineHandler<const S extends EndpointSchemas & { response: StandardSchemaV1 }>(schemas: S & StringInputs<S>, handler: (context: EndpointContext<S>) => Returns<InferOutput<S['response']> | Response>): Endpoint<S, InferOutput<S['response']>>
export function defineHandler<const S extends EndpointSchemas & { response?: undefined }, R>(schemas: S & StringInputs<S>, handler: (context: EndpointContext<S>) => Returns<R>): Endpoint<S, R>
export function defineHandler<R, P extends RouteParams = Record<string, string>>(handler: (context: EndpointContext<{}, P>) => Returns<R>): Endpoint<{}, R>
export function defineHandler(schemas: EndpointSchemas | ((context: never) => unknown), handler?: (context: never) => unknown): RequestHandler {
  if (typeof schemas === 'function') [schemas, handler] = [{}, schemas]
  const answer: RequestHandler = async (context) => {
    const params = schemas.params ? await check(schemas.params, context.params) : { value: context.params }
    if (params.issues) return invalid('params', params.issues)
    const query = schemas.query ? await check(schemas.query, listed(shapeOf(schemas.query), entries(context.url.searchParams))) : { value: entries(context.url.searchParams) }
    if (query.issues) return invalid('query', query.issues)
    let body: unknown
    const { request } = context
    if (schemas.body) {
      const type = request.headers.get('content-type') ?? ''
      const mime = type.split(';')[0]!.trim().toLowerCase()
      const json = mime === 'application/json' || mime.endsWith('+json')
      const files = schemas.files
      // An endpoint that takes files takes them only as multipart: JSON could carry a forged handler's value
      const sent = request.method !== 'GET' && request.method !== 'HEAD'
      if (files && sent && mime !== 'multipart/form-data') return problem(415, 'Unsupported Media Type', { accept: ['multipart/form-data'] })
      const readable = json || mime === 'application/x-www-form-urlencoded' || mime === 'multipart/form-data'
      // #1922: a body the schema can't read (text/plain: fetch()'s default for a string, or no type) is a 415 naming the
      // types it reads, not a schema error about a missing body. No body at all: the schema decides.
      if (sent && !readable && (mime || request.body)) return problem(415, 'Unsupported Media Type', { accept: ['application/json', 'application/x-www-form-urlencoded', 'multipart/form-data'] })
      if (sent && readable) {
        const body$ = counted(request, schemas.bodyLimit ?? (context as Record<symbol, number | undefined>)[SITE_LIMIT] ?? DEFAULT_BODY_LIMIT)
        if (body$ === TOO_LARGE) return problem(413, 'Payload too large')
        const { read, over } = body$
        if (json) {
          let text: string
          try { text = await read.text() } catch (err) { if (tooLarge(err) || over()) return problem(413, 'Payload too large'); throw err }
          if (text) try { body = JSON.parse(text) } catch { return invalid('body', [{ message: 'Invalid JSON', path: [] }]) }
        } else if (files) {
          // #1610: each file to its field's handler as it arrives; what that returns stands in for the file. Only a
          // handler gives a file field its value: text at or under one (video, video.path) would forge it.
          const boundary = /;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(type)
          if (!boundary || !read.body) return invalid('body', [{ message: 'Invalid form data', path: [] }])
          const isFile = (name: string) => Object.keys(files).some((f) => name === f || name.startsWith(`${f}.`))
          const pairs: [string, unknown][] = []
          try {
            for await (const part of parts(read.body, boundary[1] ?? boundary[2]!)) {
              if (part.filename === undefined) {
                if (isFile(part.name)) return invalid('body', [{ message: 'Expected a file', path: part.name.split('.') }])
                pairs.push([part.name, part.value])
                continue
              }
              if (!Object.hasOwn(files, part.name)) return invalid('body', [{ message: 'Unexpected file', path: part.name.split('.') }])
              if (!part.filename) continue // a file input left empty
              const value = await files[part.name]!({ field: part.name, filename: part.filename, type: part.type, stream: part.stream })
              if (value instanceof Response) return value // leaving the loop stops the reading
              if (value !== undefined) pairs.push([part.name, value])
            }
          } catch (err) {
            if (tooLarge(err) || over()) return problem(413, 'Payload too large')
            if ((err as Record<symbol, unknown> | null)?.[MALFORMED]) return invalid('body', [{ message: 'Invalid form data', path: [] }])
            throw err
          }
          body = nested(entries(pairs as [string, FormDataEntryValue][]))
        } else {
          try { body = nested(entries(await read.formData())) } catch (err) { if (tooLarge(err) || over()) return problem(413, 'Payload too large'); return invalid('body', [{ message: 'Invalid form data', path: [] }]) }
        }
      }
      const checked = await check(schemas.body, json ? body : listed(shapeOf(schemas.body), body))
      // From a form (no JavaScript), the errors by path and the values sent too, for a server page to render again
      if (checked.issues) {
        const answer = invalid('body', checked.issues)
        if (json || body === undefined) return answer
        const errors: Record<string, string> = {}
        for (const i of checked.issues) errors[i.path.join('.')] ??= i.message
        return mark(answer, { values: body, errors })
      }
      body = checked.value
    }
    const result = await (handler as (context: unknown) => unknown)({ ...context, params: params.value, query: query.value, body })
    return result instanceof Response ? result : result === undefined ? new Response(null, { status: 204 }) : Response.json(result)
  }
  Object.defineProperty(answer, KEY, { value: schemas })
  return answer
}

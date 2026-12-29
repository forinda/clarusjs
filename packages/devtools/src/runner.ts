// The endpoint runner's pieces (#1656): a request prefilled from an endpoint's JSON Schemas (api.endpoints()), and its
// answer read back. Plain functions; the panel's Routes tab uses them.

type Schema = { type?: string | string[]; format?: string; pattern?: string; properties?: Record<string, Schema>; items?: Schema; enum?: unknown[]; const?: unknown; default?: unknown; examples?: unknown[]; minimum?: number; required?: string[]; anyOf?: Schema[]; oneOf?: Schema[] } | null | undefined

/** An endpoint as api.endpoints() gives it (clarusjs/src/vite/endpoint-manifest.ts, EndpointEntry). */
export type EndpointEntry = { route: string; file: string; methods: { method: string; params: string[]; schemas: Partial<Record<'params' | 'query' | 'body' | 'response', Schema>>; bodyOptional?: true; files?: string[]; notes?: string[] }[] }

// A string of a format: one that passes it (a date and a bigint come as these strings: the manifest maps them).
const FORMATS: Record<string, (now: Date) => string> = {
  'date-time': (now) => now.toISOString(), date: (now) => now.toISOString().slice(0, 10), time: (now) => now.toISOString().slice(11, 19),
  email: () => 'user@example.com', uri: () => 'https://example.com', url: () => 'https://example.com', uuid: () => crypto.randomUUID(),
}

/** A value of the schema's shape: its default, an example, its const or first choice, else one of its type (a string by its format). */
export function sampleOf(schema: Schema, now = new Date()): unknown {
  if (!schema || typeof schema !== 'object') return {}
  if ('default' in schema) return schema.default
  if (schema.examples?.length) return schema.examples[0]
  if ('const' in schema) return schema.const
  if (schema.enum?.length) return schema.enum[0]
  const choices = schema.anyOf ?? schema.oneOf
  if (choices) return sampleOf(choices.find((c) => c?.type !== 'null') ?? choices[0], now)
  const type = Array.isArray(schema.type) ? schema.type.find((t) => t !== 'null') : schema.type
  switch (type) {
    case 'string': return FORMATS[schema.format ?? '']?.(now) ?? (schema.pattern === '^-?\\d+$' ? '0' : '')
    case 'number': case 'integer': return schema.minimum ?? 0
    case 'boolean': return false
    case 'array': return []
    case 'null': return null
    default: return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([k, s]) => [k, sampleOf(s, now)]))
  }
}

/** The route's pattern with its params, each segment encoded; an empty optional catch-all drops out. */
export const fillPath = (pattern: string, params: Record<string, string>): string =>
  pattern.split('/').flatMap((seg) => {
    const m = /^\[(\[)?(\.\.\.)?([^\]]+)\]?\]$/.exec(seg)
    if (!m) return [seg]
    const value = params[m[3]!] ?? ''
    if (m[1] && !value) return []
    return [m[2] ? value.split('/').map(encodeURIComponent).join('/') : encodeURIComponent(value)]
  }).join('/') || '/'

/** An object as a query string (with its ?): arrays repeat, objects go as JSON; '' for none. */
export function toQuery(query: unknown): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(query && typeof query === 'object' ? query : {})) {
    if (v === undefined) continue
    for (const one of Array.isArray(v) ? v : [v]) q.append(k, one !== null && typeof one === 'object' ? JSON.stringify(one) : String(one))
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}

// JSON that pastes as the same object: every number in it reads back as written (9007199254740993 wouldn't: it stays
// a string; a number inside a string counts too, so such a body is a string, the safe side)
const isJson = (s: string) => {
  try { JSON.parse(s) } catch { return false }
  if (/"__proto__"\s*:/.test(s)) return false // as a literal, a __proto__ key sets the prototype (#1723 review)
  return /^\s*[[{]/.test(s) && (s.match(/-?\d+(\.\d+)?([eE][+-]?\d+)?/g) ?? []).every((n) => String(Number(n)) === n)
}

/** A form body's field: text, or files (from an <input type="file">; only their names reach the code). `off`: not sent. */
export type FormField = { name: string; kind: 'text' | 'file'; value: string; filenames?: string[]; off?: boolean }

/**
 * A form's fields for a method: its file fields (defineHandler's files), then its body schema's other fields as text.
 * An object's fields are dotted names (account.email), as the server nests them: a text field holds text, never JSON
 * for an object. A file field's own path, and what's under it, isn't a text field.
 */
export function formFields(info: { files?: string[]; schemas: { body?: Schema } }, now = new Date()): FormField[] {
  const files = info.files ?? []
  const filed = (name: string) => files.some((f) => f === name || f.startsWith(`${name}.`) || name.startsWith(`${f}.`))
  // An optional field starts off: sent empty, a min(1) or a format would refuse it; left out, it passes
  const text = (parent: Schema | undefined, at: string, optional: boolean): FormField[] => Object.entries((parent?.properties ?? {}) as Record<string, Schema>).flatMap(([key, schema]) => {
    const name = at ? `${at}.${key}` : key
    const off = optional || !(parent?.required ?? []).includes(key)
    if (files.includes(name) || (filed(name) && !schema?.properties)) return []
    if (schema?.properties && typeof schema.properties === 'object') return text(schema, name, off)
    const v = sampleOf(schema, now)
    return [{ name, kind: 'text' as const, value: v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''), ...(off ? { off } : {}) }]
  })
  return [...files.map((name) => ({ name, kind: 'file' as const, value: '' })), ...text(info.schemas.body, '', false)]
}

// The fields a form sends: named, not turned off, and a file field only with files picked (Run sends no part for one)
const sent = (form: FormField[]) => form.filter((f) => f.name && !f.off && (f.kind === 'text' || f.filenames?.length))

/** A form body's headers: the browser writes multipart's content-type, with its boundary, so a typed one goes. */
export const withoutContentType = (headers: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(headers).filter(([k]) => k.toLowerCase() !== 'content-type'))

// A picked file's name in a comment: as a JSON string, line separators escaped too, so no character of it ends the line
const quoted = (name: string) => JSON.stringify(name).replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'))

type Parts = { method: string; url: string; headers: Record<string, string>; body?: string; form?: FormField[] }

/** The request as a fetch() call to paste; a form body as the FormData it builds. */
export function asFetch({ method, url, headers, body, form }: Parts): string {
  const lines: string[] = []
  // A file: one append per file picked, each a File from an <input type="file"> (one: file; more: file1, file2…)
  const before = form ? ['const form = new FormData()', ...sent(form).flatMap((f) => f.kind === 'text'
    ? [`form.append(${JSON.stringify(f.name)}, ${JSON.stringify(f.value)})`]
    : f.filenames!.map((n, i, all) => `form.append(${JSON.stringify(f.name)}, file${all.length > 1 ? i + 1 : ''}) // ${quoted(n)}: a File, from an <input type="file">`))] : []
  if (method !== 'GET') lines.push(`  method: ${JSON.stringify(method)},`)
  if (Object.keys(headers).length) lines.push(`  headers: ${JSON.stringify(headers)},`)
  // The body as typed, as Run sends it: parsing and re-printing would round big numbers. JSON goes as the object it
  // is, in JSON.stringify(), to read and edit (#1723); anything else as a string.
  if (form) lines.push('  body: form,')
  else if (body !== undefined) lines.push(`  body: ${isJson(body) ? `JSON.stringify(${body.trim().replace(/\n/g, '\n  ')})` : JSON.stringify(body)},`)
  const call = lines.length ? `await fetch(${JSON.stringify(url)}, {\n${lines.join('\n')}\n})` : `await fetch(${JSON.stringify(url)})`
  return [...before, call].join('\n')
}

/** The request as a curl command (the URL absolute), each part single-quoted for a POSIX shell. The body goes as typed,
 *  with --data-raw (--data would read a body starting with @ from a file); HEAD is --head, which doesn't wait for a body. */
export function asCurl({ method, url, headers, body, form }: Parts): string {
  const q = (s: string) => `'${s.replace(/'/g, "'\\''")}'`
  const verb = method === 'GET' ? '' : method === 'HEAD' ? '--head ' : `-X ${method} `
  const parts = [`curl ${verb}${q(url)}`, ...Object.entries(headers).map(([k, v]) => `-H ${q(`${k}: ${v}`)}`)]
  // A form: text with --form-string (-F would read a value starting with @ or < from a file), each file by its name
  if (form) for (const f of sent(form)) {
    if (f.kind === 'text') parts.push(`--form-string ${q(`${f.name}=${f.value}`)}`)
    // the name in double quotes, \ and " escaped: curl reads ; , and " in a -F value as its own syntax (type=, a list)
    else for (const name of f.filenames!) parts.push(`-F ${q(`${f.name}=@"${name.replace(/[\\"]/g, '\\$&')}"`)}`)
  }
  else if (body !== undefined) parts.push(`--data-raw ${q(body)}`)
  return parts.join(' \\\n  ')
}

/** Shared headers under an endpoint's own: an own header replaces a shared one whatever the case of its name. */
export function mergeHeaders(shared: Record<string, string>, own: Record<string, string>): Record<string, string> {
  const names = new Set(Object.keys(own).map((k) => k.toLowerCase()))
  return { ...Object.fromEntries(Object.entries(shared).filter(([k]) => !names.has(k.toLowerCase()))), ...own }
}

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void }

/**
 * localStorage can throw (storage blocked, quota): a read falls back, a write is skipped, the panel keeps working. The
 * store comes as a function: with storage blocked, reading the localStorage global itself throws (#2060).
 */
export function readStore(store: () => Store, key: string, fallback: string): string {
  try { return store().getItem(key) ?? fallback } catch { return fallback }
}
export function writeStore(store: () => Store, key: string, value: string): void {
  try { store().setItem(key, value) } catch {}
}

/** A problem+json answer's issues (defineHandler()'s 400), each by its path in the part: body.items[0].qty. */
export function issuesOf(body: unknown): { path: string; message: string }[] {
  const b = body as { part?: string; issues?: { message: string; path?: (string | number)[] }[] } | null
  if (!b || typeof b !== 'object' || !Array.isArray(b.issues)) return []
  return b.issues.map((i) => ({
    path: (i.path ?? []).reduce<string>((at, key) => (typeof key === 'number' ? `${at}[${key}]` : at ? `${at}.${key}` : String(key)), b.part ?? ''),
    message: i.message,
  }))
}

/** Server-Timing (the dev trace, #1655) as steps: name, time and the file in its desc. */
export function timingsOf(header: string | null): { step: string; ms: number; file: string }[] {
  if (!header) return []
  // Entries split on commas outside quotes: a file name may have one
  return (header.match(/(?:[^,"]|"(?:[^"\\]|\\.)*")+/g) ?? []).map((entry) => {
    const [name, ...params] = entry.trim().split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    const get = (key: string) => params.find((p) => p.trim().startsWith(`${key}=`))?.trim().slice(key.length + 1)
    const desc = get('desc')
    return { step: name!.trim(), ms: Number(get('dur') ?? 0), file: unescapeFile(desc?.startsWith('"') ? JSON.parse(desc) : desc ?? '') }
  })
}

/** A file name as the dev trace's headers write it (beyond ASCII and % escaped, #2010), as it is. */
export function unescapeFile(name: string): string {
  try { return decodeURI(name) } catch { return name }
}

/** A status's badge tone (panel.css data-tone): 2xx success, 3xx info, 4xx warning, 5xx danger. */
export const statusTone = (status: number): 'success' | 'info' | 'warning' | 'danger' | 'neutral' =>
  status >= 500 ? 'danger' : status >= 400 ? 'warning' : status >= 300 ? 'info' : status >= 200 ? 'success' : 'neutral'

/** A site path under the app's base (Vite's `base`, from the bridge): `/api/ping` is `/docs/api/ping` under `/docs/`. */
export const withBase = (base: string | undefined, path: string): string => (base ?? '/').replace(/\/$/, '') + path

/** How an answer's body is shown, by its content-type: as text (with a tree for JSON), rendered, played, or as a file. */
export type PreviewKind = 'json' | 'html' | 'image' | 'audio' | 'video' | 'pdf' | 'text' | 'binary'
export function previewKind(contentType: string): PreviewKind {
  const type = contentType.split(';')[0]!.trim().toLowerCase()
  if (!type) return 'text'
  if (type === 'application/json' || type.endsWith('+json')) return 'json'
  if (type === 'text/html') return 'html'
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('audio/')) return 'audio'
  if (type.startsWith('video/')) return 'video'
  if (type === 'application/pdf') return 'pdf'
  if (type.startsWith('text/') || /^application\/(xml|javascript|x-www-form-urlencoded|x-ndjson)$/.test(type) || type.endsWith('+xml')) return 'text'
  return 'binary'
}

/**
 * A JSON value as rows (no recursion in a template): a row per value, a folded object or array without its children.
 * A row's path is a JSON Pointer (/a~1b/0): keys holding . or / can't make two values share one.
 */
export type JsonRow = { path: string; depth: number; key: string; text: string; fold: boolean; open: boolean }
export function jsonRows(value: unknown, folded: Set<string>, path = '', depth = 0, key = ''): JsonRow[] {
  if (value === null || typeof value !== 'object') return [{ path, depth, key, text: JSON.stringify(value) ?? String(value), fold: false, open: false }]
  const list = Array.isArray(value)
  const entries: [string, unknown][] = list ? value.map((v, i) => [String(i), v]) : Object.entries(value)
  const open = !folded.has(path)
  const head: JsonRow = { path, depth, key, text: list ? `[${entries.length}]` : `{${entries.length}}`, fold: true, open }
  return [head, ...(open ? entries.flatMap(([k, v]) => jsonRows(v, folded, `${path}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`, depth + 1, k)) : [])]
}

/** A size to read: 512 B, 2.0 KB, 3.0 MB. */
export const bytes = (n: number): string => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`)

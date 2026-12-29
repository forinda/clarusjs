// #1656: the endpoint runner's pieces: a request prefilled from an endpoint's JSON Schemas, sent, and its answer read.
import { expect, test } from 'vitest'
import { unescapeFile, asCurl, asFetch, fillPath, mergeHeaders, readStore, writeStore, issuesOf, sampleOf, statusTone, timingsOf, toQuery, withBase, formFields, withoutContentType, previewKind, jsonRows, bytes } from '../src/runner.ts'

test('sampleOf: a value of the schema\'s shape, taking its default, example, const or first choice', () => {
  expect(sampleOf({ type: 'object', properties: { name: { type: 'string' }, age: { type: 'integer', minimum: 18 }, admin: { type: 'boolean' }, tags: { type: 'array', items: { type: 'string' } }, kind: { enum: ['a', 'b'] }, size: { type: 'number', default: 3 }, mail: { type: 'string', examples: ['a@b.c'] }, v: { const: 2 } } }))
    .toEqual({ name: '', age: 18, admin: false, tags: [], kind: 'a', size: 3, mail: 'a@b.c', v: 2 })
  expect(sampleOf({ type: ['string', 'null'] })).toBe('')
  expect(sampleOf({ anyOf: [{ type: 'null' }, { type: 'number' }] })).toBe(0)
  expect(sampleOf({ type: 'object', properties: { inner: { type: 'object', properties: { x: { type: 'number' } } } } })).toEqual({ inner: { x: 0 } })
  expect(sampleOf(undefined)).toEqual({})
  expect(sampleOf(null)).toEqual({})
  expect(sampleOf({})).toEqual({})
})

test('fillPath: params into the pattern, each segment encoded; an empty optional catch-all drops out', () => {
  expect(fillPath('/api/items/[id]', { id: 'a b/c' })).toBe('/api/items/a%20b%2Fc')
  expect(fillPath('/files/[...path]', { path: 'a b/c' })).toBe('/files/a%20b/c')
  expect(fillPath('/docs/[[...rest]]', { rest: '' })).toBe('/docs')
  expect(fillPath('/docs/[[...rest]]', {})).toBe('/docs')
  expect(fillPath('/api/ping', {})).toBe('/api/ping')
})

test('toQuery: an object as a query string; arrays repeat, objects as JSON, nothing for none', () => {
  expect(toQuery({ q: 'a b', page: 2, tags: ['x', 'y'], f: { a: 1 }, skip: undefined })).toBe('?q=a+b&page=2&tags=x&tags=y&f=%7B%22a%22%3A1%7D')
  expect(toQuery({})).toBe('')
  expect(toQuery(null)).toBe('')
})

test('asFetch: the request as a fetch() call to paste', () => {
  expect(asFetch({ method: 'POST', url: '/api/items?x=1', headers: { 'content-type': 'application/json' }, body: '{"name":"a"}' }))
    .toBe('await fetch("/api/items?x=1", {\n  method: "POST",\n  headers: {"content-type":"application/json"},\n  body: JSON.stringify({"name":"a"}),\n})')
  expect(asFetch({ method: 'GET', url: '/api/ping', headers: {} })).toBe('await fetch("/api/ping")')
  expect(asFetch({ method: 'POST', url: '/x', headers: {}, body: 'not json' })).toBe('await fetch("/x", {\n  method: "POST",\n  body: "not json",\n})')  // #1723: a JSON body as typed, an object to read and edit, its lines indented with the call's
  expect(asFetch({ method: 'PUT', url: '/x', headers: {}, body: '{\n  "title": "Write"\n}' })).toBe('await fetch("/x", {\n  method: "PUT",\n  body: JSON.stringify({\n    "title": "Write"\n  }),\n})')
})

test('issuesOf: a problem+json answer\'s issues by path; none for another body', () => {
  expect(issuesOf({ type: 'about:blank', title: 'Invalid request', status: 400, part: 'body', issues: [{ message: 'Expected string', path: ['name'] }, { message: 'Too small', path: ['items', 0, 'qty'] }, { message: 'Required', path: [] }] }))
    .toEqual([{ path: 'body.name', message: 'Expected string' }, { path: 'body.items[0].qty', message: 'Too small' }, { path: 'body', message: 'Required' }])
  expect(issuesOf({ ok: true })).toEqual([])
  expect(issuesOf('text')).toEqual([])
})

test('timingsOf: Server-Timing as steps', () => {
  expect(timingsOf('guard;dur=1.25;desc="src/pages/+guard.ts", render;dur=3;desc="src/pages/a, b.tscl"'))
    .toEqual([{ step: 'guard', ms: 1.25, file: 'src/pages/+guard.ts' }, { step: 'render', ms: 3, file: 'src/pages/a, b.tscl' }])
  expect(timingsOf(null)).toEqual([])
})

test('statusTone: success, redirect, client error, server error', () => {
  expect([200, 201, 304, 303, 400, 404, 500, 0].map(statusTone)).toEqual(['success', 'success', 'info', 'info', 'warning', 'warning', 'danger', 'neutral'])
})

test('withBase: the app base before a site path (#1659 review)', () => {
  expect(withBase('/', '/api/ping')).toBe('/api/ping')
  expect(withBase('/docs/', '/api/ping?x=1')).toBe('/docs/api/ping?x=1')
  expect(withBase('/docs/', '/')).toBe('/docs/')
  expect(withBase(undefined, '/items/1')).toBe('/items/1')
})

test('asCurl: the request as a curl command, each part quoted for the shell', () => {
  expect(asCurl({ method: 'GET', url: 'http://localhost:5173/api/ping', headers: {} })).toBe("curl 'http://localhost:5173/api/ping'")
  expect(asCurl({ method: 'POST', url: 'http://localhost:5173/api/items', headers: { 'content-type': 'application/json' }, body: '{ "name": "it\'s" }' }))
    .toBe("curl -X POST 'http://localhost:5173/api/items' \\\n  -H 'content-type: application/json' \\\n  --data-raw '{ \"name\": \"it'\\''s\" }'")
})

test('sampleOf: a string by its format (a date-time now, a date today) or a digits pattern, so the prefilled request passes', () => {
  const now = new Date('2026-12-18T10:30:00.000Z')
  expect(sampleOf({ type: 'object', properties: {
    at: { type: 'string', format: 'date-time' }, day: { type: 'string', format: 'date' }, id: { type: 'string', pattern: '^-?\\d+$' },
    mail: { type: 'string', format: 'email' }, link: { type: 'string', format: 'uri' }, plain: { type: 'string' },
  } }, now)).toEqual({ at: '2026-12-18T10:30:00.000Z', day: '2026-12-18', id: '0', mail: 'user@example.com', link: 'https://example.com', plain: '' })
  expect(sampleOf({ type: 'string', format: 'uuid' })).toMatch(/^[0-9a-f-]{36}$/)
})

test('review: the copied request sends the body exactly as typed: no file read, no rounded numbers', () => {
  const big = '{"id":9007199254740993}'
  expect(asCurl({ method: 'POST', url: 'http://x/a', headers: {}, body: '@example.txt' })).toContain("--data-raw '@example.txt'")
  expect(asCurl({ method: 'POST', url: 'http://x/a', headers: {}, body: big })).toContain(`--data-raw '${big}'`)
  expect(asFetch({ method: 'POST', url: '/a', headers: {}, body: big })).toContain(`body: ${JSON.stringify(big)},`)
})

test('review: a HEAD request is curl --head, which doesn\'t wait for a body', () => {
  expect(asCurl({ method: 'HEAD', url: 'http://x/a', headers: {} })).toBe("curl --head 'http://x/a'")
})

test('review: an endpoint\'s header replaces a shared one whatever the case of its name', () => {
  expect(mergeHeaders({ Authorization: 'shared', 'x-a': '1' }, { authorization: 'own' })).toEqual({ 'x-a': '1', authorization: 'own' })
})

test('review: blocked browser storage reads as the fallback and a failed write is ignored', () => {
  const blocked = { getItem: () => { throw new Error('SecurityError') }, setItem: () => { throw new Error('QuotaExceededError') } }
  expect(readStore(() => blocked, 'k', '{}')).toBe('{}')
  expect(() => writeStore(() => blocked, 'k', 'v')).not.toThrow()
  const store = new Map<string, string>()
  const ok = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
  writeStore(() => ok, 'k', 'v')
  expect(readStore(() => ok, 'k', '{}')).toBe('v')
  expect(readStore(() => ok, 'none', '{}')).toBe('{}')
})

// #1723 review: an object literal's __proto__ key sets the prototype (or, twice, is a syntax error): such a body stays
// the string Run sends
test('#1723: a JSON body with a __proto__ key is copied as a string', () => {
  for (const body of ['{"__proto__": {"enabled": true}}', '{"a": {"__proto__": 1, "__proto__": 2}}'])
    expect(asFetch({ method: 'POST', url: '/x', headers: {}, body })).toBe(`await fetch("/x", {\n  method: "POST",\n  body: ${JSON.stringify(body)},\n})`)
})

test('formFields: a handler\'s file fields, then its body schema\'s other fields as text, prefilled', () => {
  const fields = formFields({ files: ['video'], schemas: { body: { type: 'object', required: ['title', 'video'], properties: { title: { type: 'string', default: 'Talk' }, slots: { type: 'integer' }, video: { type: 'object' } } } } })
  expect(fields).toEqual([
    { name: 'video', kind: 'file', value: '' },
    { name: 'title', kind: 'text', value: 'Talk' },
    { name: 'slots', kind: 'text', value: '0', off: true }, // optional: starts off, not sent until ticked
  ])
  expect(formFields({ schemas: {} })).toEqual([])
})

test('a form body as code: FormData for fetch (no content-type: the browser sets the boundary), -F for curl', () => {
  const form = [{ name: 'title', kind: 'text' as const, value: "Ada's @talk" }, { name: 'video', kind: 'file' as const, value: '', filenames: ['clip.mp4'] }, { name: 'slides', kind: 'file' as const, value: '', filenames: ['a.pdf', 'b.pdf'] }, { name: 'cover', kind: 'file' as const, value: '', filenames: [] }]
  expect(asFetch({ method: 'POST', url: '/api/talks', headers: {}, form })).toBe([
    'const form = new FormData()',
    'form.append("title", "Ada\'s @talk")',
    'form.append("video", file) // "clip.mp4": a File, from an <input type="file">',
    'form.append("slides", file1) // "a.pdf": a File, from an <input type="file">',
    'form.append("slides", file2) // "b.pdf": a File, from an <input type="file">',
    'await fetch("/api/talks", {',
    '  method: "POST",',
    '  body: form,',
    '})',
  ].join('\n'))
  // text through --form-string: -F would read a value starting with @ or < from a file
  expect(asCurl({ method: 'POST', url: 'https://x.test/api/talks', headers: {}, form })).toBe([
    "curl -X POST 'https://x.test/api/talks'",
    `  --form-string 'title=Ada'\\''s @talk'`,
    `  -F 'video=@"clip.mp4"'`,
    `  -F 'slides=@"a.pdf"'`,
    `  -F 'slides=@"b.pdf"'`,
  ].join(' \\\n'))
})

test('review (#1824): a field turned off, or a file field with nothing picked, isn\'t in the copied request (Run sends neither)', () => {
  const form = [{ name: 'note', kind: 'text' as const, value: '', off: true }, { name: 'cover', kind: 'file' as const, value: '' }, { name: 'title', kind: 'text' as const, value: 'T' }]
  expect(asFetch({ method: 'POST', url: '/u', headers: {}, form })).not.toMatch(/note|cover/)
  expect(asCurl({ method: 'POST', url: 'https://x.test/u', headers: {}, form })).toBe("curl -X POST 'https://x.test/u' \\\n  --form-string 'title=T'")
})

test('review (#1824): an object in a form body is dotted fields, as the server nests them; a file\'s path isn\'t a text field', () => {
  const body = { type: 'object', required: ['account', 'media'], properties: {
    account: { type: 'object', required: ['email', 'age'], properties: { email: { type: 'string', default: 'a@x.test' }, age: { type: 'integer' } } },
    media: { type: 'object', properties: { video: { type: 'object', properties: { key: { type: 'string' } } }, caption: { type: 'string' } } },
  } }
  expect(formFields({ files: ['media.video'], schemas: { body } }).map((f) => `${f.kind}:${f.name}=${f.value}${f.off ? ' (off)' : ''}`)).toEqual([
    'file:media.video=', 'text:account.email=a@x.test', 'text:account.age=0', 'text:media.caption= (off)',
  ])
})

test('withoutContentType: a form body drops a typed content-type, whatever its case', () => {
  expect(withoutContentType({ 'Content-Type': 'application/json', authorization: 'Bearer x' })).toEqual({ authorization: 'Bearer x' })
})

test('previewKind: how an answer is shown, by its content-type', () => {
  expect(previewKind('application/json; charset=utf-8')).toBe('json')
  expect(previewKind('application/problem+json')).toBe('json')
  expect(previewKind('text/html; charset=utf-8')).toBe('html')
  expect(previewKind('image/png')).toBe('image')
  expect(previewKind('image/svg+xml')).toBe('image')
  expect(previewKind('audio/mpeg')).toBe('audio')
  expect(previewKind('video/mp4')).toBe('video')
  expect(previewKind('application/pdf')).toBe('pdf')
  expect(previewKind('text/plain')).toBe('text')
  expect(previewKind('application/xml')).toBe('text')
  expect(previewKind('text/event-stream')).toBe('text')
  expect(previewKind('application/octet-stream')).toBe('binary')
  expect(previewKind('')).toBe('text')
})

test('jsonRows: a JSON value as rows to fold, a folded object or array showing its size', () => {
  const value = { user: { name: 'Ada', tags: ['a', 'b'] }, ok: true }
  expect(jsonRows(value, new Set())).toEqual([
    { path: '', depth: 0, key: '', text: '{2}', fold: true, open: true },
    { path: '/user', depth: 1, key: 'user', text: '{2}', fold: true, open: true },
    { path: '/user/name', depth: 2, key: 'name', text: '"Ada"', fold: false, open: false },
    { path: '/user/tags', depth: 2, key: 'tags', text: '[2]', fold: true, open: true },
    { path: '/user/tags/0', depth: 3, key: '0', text: '"a"', fold: false, open: false },
    { path: '/user/tags/1', depth: 3, key: '1', text: '"b"', fold: false, open: false },
    { path: '/ok', depth: 1, key: 'ok', text: 'true', fold: false, open: false },
  ])
  expect(jsonRows(value, new Set(['/user'])).map((r) => r.path)).toEqual(['', '/user', '/ok'])
})

test('review (#1824): keys holding . or / never give two values one path, so folding one folds only it', () => {
  const rows = jsonRows({ 'a.b': { x: 1 }, a: { b: { y: 2 } }, 'c/d': 1, 'e~': 2 }, new Set(['/a.b']))
  expect(rows.map((r) => r.path)).toEqual(['', '/a.b', '/a', '/a/b', '/a/b/y', '/c~1d', '/e~0'])
})

test('bytes: a size to read', () => {
  expect(bytes(512)).toBe('512 B')
  expect(bytes(2048)).toBe('2.0 KB')
  expect(bytes(3 * 1024 * 1024)).toBe('3.0 MB')
})

test('review: a picked file\'s name can\'t leave the comment it\'s in (fetch) or add options to -F (curl)', () => {
  const form = [{ name: 'doc', kind: 'file' as const, value: '', filenames: ['a\nalert(1)//\u2028b.txt', 'x;type=text/html,"q\\.txt'] }]
  const fetchCode = asFetch({ method: 'POST', url: '/u', headers: {}, form })
  expect(fetchCode.split('\n').filter((l) => l.startsWith('form.append'))).toHaveLength(2)
  expect(fetchCode).not.toMatch(/[\u2028\u2029]/)
  expect(fetchCode).toContain('// "a\\nalert(1)//\\u2028b.txt": a File')
  expect(fetchCode).toContain('// "x;type=text/html,\\"q\\\\.txt": a File')
  const curl = asCurl({ method: 'POST', url: 'https://x.test/u', headers: {}, form })
  expect(curl).toContain(`-F 'doc=@"a`)
  expect(curl).toContain(`-F 'doc=@"x;type=text/html,\\"q\\\\.txt"'`)
})

test('#2060 with storage blocked (reading the localStorage global throws), a read falls back and a write is skipped', () => {
  const blocked = () => { throw new DOMException('Access is denied for this document.', 'SecurityError') }
  expect(readStore(blocked, 'clarusjs-devtools:shared-headers', '{}')).toBe('{}')
  expect(() => writeStore(blocked, 'clarusjs-devtools:run:/api/x:GET', '{}')).not.toThrow()
})

test('#2010 review: file names the dev trace escaped are read back as they are', () => {
  // as clarusjs's trace writes them: beyond ASCII and % escaped, the rest as it is
  expect(timingsOf('render;dur=1;desc="src/pages/100%25/caf%C3%A9%20.tscl", guard;dur=2;desc="src/pages/[id]/+guard.ts"').map((t) => t.file)).toEqual(['src/pages/100%/café .tscl', 'src/pages/[id]/+guard.ts'])
  expect(unescapeFile('render src/pages/%F0%9F%98%80.tscl')).toBe('render src/pages/😀.tscl')
  expect(unescapeFile('src/pages/100%.tscl')).toBe('src/pages/100%.tscl') // not escaped (an older server): kept
})

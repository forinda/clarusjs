// #1799: the disk storage cpanelStorage() provides: files under one folder, by key, never outside it.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { diskStorage } from '../src/storage/disk.ts'

const root = () => mkdtempSync(resolve(tmpdir(), 'clarus-disk-'))
const text = async (stream: ReadableStream<Uint8Array> | null) => (stream ? await new Response(stream).text() : null)

test('put, get, stat, exists and delete a file by its key; the type comes from the extension', async () => {
  const files = diskStorage({ root: root(), baseUrl: '/uploads' })
  await files.put('avatars/ada.png', new Uint8Array([1, 2, 3]))
  expect(await files.get('avatars/ada.png')).toEqual(new Uint8Array([1, 2, 3]))
  expect(await files.stat('avatars/ada.png')).toMatchObject({ key: 'avatars/ada.png', size: 3, contentType: 'image/png' })
  expect(await files.exists('avatars/ada.png')).toBe(true)
  await files.delete('avatars/ada.png')
  await files.delete('avatars/ada.png') // not there: not an error
  expect(await files.get('avatars/ada.png')).toBeNull()
  expect(await files.stat('avatars/ada.png')).toBeNull()
})

test('a body may be bytes, a string, a Blob or a stream, written as it arrives', async () => {
  const files = diskStorage({ root: root() })
  await files.put('a.txt', 'hello')
  await files.put('b.txt', new Blob(['blob']))
  await files.put('c.txt', new Blob(['streamed']).stream())
  expect(await text(await files.getStream('a.txt'))).toBe('hello')
  expect(await text(await files.getStream('b.txt'))).toBe('blob')
  expect(await text(await files.getStream('c.txt'))).toBe('streamed')
  expect(await text(await files.getStream('c.txt', { start: 2, end: 4 }))).toBe('rea')
})

test('maxBytes: a larger body is refused, and nothing is left behind', async () => {
  const dir = root()
  const files = diskStorage({ root: dir, maxBytes: 4 })
  await expect(files.put('big.bin', new Blob(['12345']).stream())).rejects.toThrow(/larger than 4 bytes/)
  expect(readdirSync(dir)).toEqual([])
  // Nor a moment later: the temp file's stream opens it asynchronously, so an rm() that ran before the open found
  // nothing and the open then made the file (Windows CI)
  await new Promise((done) => setTimeout(done, 100))
  expect(readdirSync(dir)).toEqual([])
})

test('keys stay inside the folder: no .., no absolute path, no backslash, no hidden file (the .htaccess)', async () => {
  const files = diskStorage({ root: root() })
  for (const key of ['../x', 'a/../../x', '/etc/passwd', 'a\\b', '', 'a//b', '.htaccess', 'a/.env', 'a\0b', 'shell.php', 'shell.php.jpg', 'a/x.PHTML', 'x.phar.png', 'x.cgi'])
    await expect(files.put(key, 'x'), key).rejects.toThrow(/invalid key/)
})

test('a symbolic link out of the folder is never followed', async () => {
  const dir = root()
  const outside = root()
  writeFileSync(resolve(outside, 'secret.txt'), 'secret')
  symlinkSync(outside, resolve(dir, 'link'))
  const files = diskStorage({ root: dir })
  expect(await files.get('link/secret.txt')).toBeNull()
  await expect(files.put('link/new.txt', 'x')).rejects.toThrow(/invalid key/)
})

test('list: keys under a prefix, in order, a page at a time; files being written are left out', async () => {
  const dir = root()
  const files = diskStorage({ root: dir })
  for (const key of ['b/2.txt', 'a/1.txt', 'b/1.txt', 'c.txt']) await files.put(key, key)
  mkdirSync(resolve(dir, 'b'), { recursive: true })
  writeFileSync(resolve(dir, 'b/.3.txt.tmp'), 'partial')
  expect((await files.list({ prefix: 'b/' })).files.map((f) => f.key)).toEqual(['b/1.txt', 'b/2.txt'])
  const first = await files.list({ limit: 2 })
  expect(first.files.map((f) => f.key)).toEqual(['a/1.txt', 'b/1.txt'])
  const second = await files.list({ limit: 2, cursor: first.cursor })
  expect(second.files.map((f) => f.key)).toEqual(['b/2.txt', 'c.txt'])
  expect(second.cursor).toBeUndefined()
})

test('url: the base URL and the key, each segment encoded', async () => {
  const files = diskStorage({ root: root(), baseUrl: 'https://media.example.com/' })
  expect(files.url('a b/ç.png')).toBe('https://media.example.com/a%20b/%C3%A7.png')
  expect(() => diskStorage({ root: root() }).url('x')).toThrow(/baseUrl/)
})

test('respond: the file with its type and protective headers; a range; 404 when missing', async () => {
  const files = diskStorage({ root: root() })
  await files.put('a.png', 'abcdef')
  const ok = await files.respond('a.png', new Request('http://x/uploads/a.png'))
  expect(ok.status).toBe(200)
  expect(ok.headers.get('content-type')).toBe('image/png')
  expect(ok.headers.get('content-length')).toBe('6')
  expect(ok.headers.get('x-content-type-options')).toBe('nosniff')
  expect(ok.headers.get('content-security-policy')).toBe('sandbox')
  expect(ok.headers.get('accept-ranges')).toBe('bytes')
  expect(ok.headers.get('content-disposition')).toBeNull()
  const part = await files.respond('a.png', new Request('http://x/', { headers: { range: 'bytes=1-3' } }))
  expect(part.status).toBe(206)
  expect(part.headers.get('content-range')).toBe('bytes 1-3/6')
  expect(await part.text()).toBe('bcd')
  expect((await files.respond('a.png', new Request('http://x/', { headers: { range: 'bytes=9-' } }))).status).toBe(416)
  expect((await files.respond('missing.png', new Request('http://x/'))).status).toBe(404)
  expect((await files.respond('../x', new Request('http://x/'))).status).toBe(404)
})

test('respond: a page or an image that can carry script (HTML, SVG, XML) is sent as a download', async () => {
  const files = diskStorage({ root: root() })
  for (const key of ['x.html', 'x.svg', 'x.xml']) {
    await files.put(key, '<script>alert(1)</script>')
    expect((await files.respond(key, new Request('http://x/'))).headers.get('content-disposition'), key).toBe('attachment')
  }
})

test('an empty file reads, streams and responds as empty', async () => {
  const files = diskStorage({ root: root() })
  await files.put('empty.txt', '')
  expect(await files.get('empty.txt')).toEqual(new Uint8Array())
  expect(await text(await files.getStream('empty.txt'))).toBe('')
  const res = await files.respond('empty.txt', new Request('http://x/'))
  expect([res.status, res.headers.get('content-length'), await res.text()]).toEqual([200, '0', ''])
})

test('a write through a link out of the folder creates nothing outside it, not even a folder', async () => {
  const dir = root()
  const outside = root()
  symlinkSync(outside, resolve(dir, 'link'))
  const files = diskStorage({ root: dir })
  await expect(files.put('link/new/file.txt', 'x')).rejects.toThrow(/invalid key/)
  expect(existsSync(resolve(outside, 'new'))).toBe(false)
  await files.put('real/deep/file.txt', 'ok') // ordinary nested folders still work
  expect(await files.get('real/deep/file.txt')).toEqual(new TextEncoder().encode('ok'))
})

test('respond: headers and body come from one version of the file, even if it is replaced mid-response', async () => {
  const files = diskStorage({ root: root() })
  await files.put('a.png', 'abcdef')
  const res = await files.respond('a.png', new Request('http://x/'))
  await files.put('a.png', 'x')
  expect([res.headers.get('content-length'), await res.text()]).toEqual(['6', 'abcdef'])
})

test('#1993 a key can\'t name a page\'s own files (a fragment, a client route\'s data): an upload is never taken for a page', async () => {
  const files = diskStorage({ root: root() })
  for (const key of ['u1/index.frag.html', 'index.frag.html', 'u1/__data.json', 'u1/INDEX.FRAG.HTML'])
    await expect(files.put(key, 'x'), key).rejects.toThrow(/invalid key/)
  await expect(files.put('u1/index.frag.html.txt', 'x')).resolves.not.toThrow()
})

test('#1998 a key Windows would read as another file is refused (trailing space or dot, reserved names, streams, its reserved characters)', async () => {
  const files = diskStorage({ root: root() })
  for (const key of ['shell.php ', 'shell.php.', 'a /x.txt', 'nul', 'NUL.txt', 'con', 'a/aux.png', 'com1.txt', 'LPT9', 'x.txt:secret', 'a<b.txt', 'a|b', 'a?b', 'a*b', 'a"b', 'a\x01b'])
    await expect(files.put(key, 'x'), JSON.stringify(key)).rejects.toThrow(/invalid key/)
  for (const key of ['console.txt', 'nul-report.pdf', 'com10.txt', 'a b.txt', 'v1.2/notes.txt']) await expect(files.put(key, 'x'), key).resolves.not.toThrow()
})

test('#2056 list({ limit: 0 }) answers an empty page; a negative or fractional limit is refused', async () => {
  const files = diskStorage({ root: mkdtempSync(resolve(tmpdir(), 'clarus-disk-')) })
  await files.put('a.txt', 'a')
  await expect(files.list({ limit: 0 })).resolves.toEqual({ files: [] })
  await expect(files.list({ limit: 0, cursor: 'a' })).resolves.toEqual({ files: [], cursor: 'a' })
  await expect(files.list({ limit: -1 })).rejects.toThrow(/limit -1/)
  await expect(files.list({ limit: 1.5 })).rejects.toThrow(/limit 1.5/)
  await expect(files.list({ limit: 1 })).resolves.toMatchObject({ files: [{ key: 'a.txt' }] })
})

test.skipIf(process.platform === 'win32')('#1998 review: a file stored under a key the new rules refuse is still read, listed and deleted, not written', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-disk-'))
  mkdirSync(resolve(root, 'media'))
  writeFileSync(resolve(root, 'media/report?.txt'), 'old') // stored by an earlier version
  const files = diskStorage({ root, baseUrl: '/files' })
  expect((await files.list()).files.map((f) => f.key)).toEqual(['media/report?.txt'])
  expect(new TextDecoder().decode((await files.get('media/report?.txt'))!)).toBe('old')
  expect(files.url('media/report?.txt')).toBe('/files/media/report%3F.txt')
  await expect(files.put('media/report?.txt', 'new')).rejects.toThrow(/invalid key/)
  await files.delete('media/report?.txt')
  expect(existsSync(resolve(root, 'media/report?.txt'))).toBe(false)
})

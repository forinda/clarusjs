// #1799: cpanelStorage(): app.files, an uploads folder outside the deployed project, with an .htaccess that keeps uploads
// from running. The folder's .htaccess is checked against real Apache (httpd in Docker) where Docker is; a built site
// stores and serves a file through dist/app.cjs.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { checkPlugin } from 'clarusjs/plugin/testing'
import cpanel, { cpanelStorage } from '../src/cpanel.ts'
import server, { uploadsDir } from '../src/cpanel-storage/server.ts'
import { MARK, prepareUploads } from '../src/storage/htaccess.ts'
import { site } from './helpers.ts'

const temp = (prefix = 'clarus-uploads-') => mkdtempSync(resolve(tmpdir(), prefix))
const docker = process.platform === 'linux' && spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0
const stop: (() => void)[] = []
afterAll(() => { for (const s of stop) s() })

test('the folder: UPLOADS_DIR; else ~/public_html/uploads on a cPanel account; else ./.uploads', () => {
  const home = temp()
  const cwd = temp()
  expect(uploadsDir('data/up', home, cwd)).toBe(resolve(cwd, 'data/up'))
  expect(uploadsDir(undefined, home, cwd)).toBe(resolve(cwd, '.uploads'))
  mkdirSync(resolve(home, 'public_html'))
  expect(uploadsDir(undefined, home, cwd)).toBe(resolve(home, 'public_html/uploads'))
})

test('its .htaccess is written when missing or still ours, and left alone once someone made it theirs', () => {
  const dir = resolve(temp(), 'uploads')
  prepareUploads(dir)
  const file = resolve(dir, '.htaccess')
  expect(readFileSync(file, 'utf8')).toMatch(new RegExp(`^${MARK.replace(/[()]/g, '\\$&')}`))
  writeFileSync(file, `${MARK}: old\n`)
  prepareUploads(dir)
  expect(readFileSync(file, 'utf8')).toContain('Require all denied')
  writeFileSync(file, 'Options -Indexes\n# mine\n')
  prepareUploads(dir)
  expect(readFileSync(file, 'utf8')).toBe('Options -Indexes\n# mine\n')
})

test('app.files: made on first read, the folder and its .htaccess with it; url() from UPLOADS_URL; UPLOADS_MAX holds', async () => {
  const dir = resolve(temp(), 'up')
  const files = server.files({ env: { UPLOADS_DIR: dir, UPLOADS_URL: 'https://media.example.com', UPLOADS_MAX: 3 }, mode: 'production' })
  expect(readFileSync(resolve(dir, '.htaccess'), 'utf8')).toContain('nosniff')
  await files.put('a.txt', 'abc')
  expect(files.url('a.txt')).toBe('https://media.example.com/a.txt')
  await expect(files.put('b.txt', 'abcd')).rejects.toThrow(/larger than 3 bytes/)
  expect((await files.list()).files.map((f) => f.key)).toEqual(['a.txt']) // the .htaccess isn't a file of the store
})

test('cpanelStorage passes checkPlugin', async () => {
  await expect(checkPlugin(cpanelStorage(), { site: site({ 'src/pages/index.tscl': '<h1>Home</h1>' }) })).resolves.toBeUndefined()
}, 300_000)

test('a built site stores an upload through app.files and serves it from a route, on dist/app.cjs', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/upload.ts': [
      "import { app, type RequestHandler } from 'clarusjs/server'",
      'export const POST: RequestHandler = async ({ request }) => {',
      "  await app.files.put('notes/hello.txt', request.body!)",
      "  return Response.json({ url: app.files.url('notes/hello.txt') })",
      '}',
    ].join('\n'),
    'src/pages/uploads/[...path].ts': [
      "import { app, type RequestHandler } from 'clarusjs/server'",
      'export const GET: RequestHandler = ({ params, request }) => app.files.respond(params.path!, request)',
    ].join('\n'),
  }, 'clarus-cpanel-storage-')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs(), cpanel(), cpanelStorage()] })).buildApp()
  const uploads = resolve(temp(), 'public_html/uploads')
  const child = spawn(process.execPath, [resolve(root, 'dist/app.cjs')], { env: { ...process.env, PORT: '0', UPLOADS_DIR: uploads }, stdio: ['ignore', 'pipe', 'inherit'] })
  stop.push(() => child.kill())
  const port = await new Promise<string>((done) => child.stdout.on('data', (d: Buffer) => { const m = /listening on (\d+)/.exec(String(d)); if (m) done(m[1]!) }))
  const url = `http://127.0.0.1:${port}`
  const posted = await fetch(`${url}/api/upload`, { method: 'POST', body: 'hello from cPanel' })
  expect(await posted.json()).toEqual({ url: '/uploads/notes/hello.txt' })
  expect(readFileSync(resolve(uploads, 'notes/hello.txt'), 'utf8')).toBe('hello from cPanel')
  const served = await fetch(`${url}/uploads/notes/hello.txt`)
  expect([served.status, served.headers.get('content-type'), served.headers.get('x-content-type-options'), await served.text()]).toEqual([200, 'text/plain; charset=utf-8', 'nosniff', 'hello from cPanel'])
  expect((await fetch(`${url}/uploads/.htaccess`)).status).toBe(404)
}, 300_000)

test.skipIf(!docker)('Apache with the .htaccess: scripts denied, no listing, HTML and SVG downloaded, every file nosniff and sandboxed', async () => {
  const dir = resolve(temp(), 'uploads')
  prepareUploads(dir)
  writeFileSync(resolve(dir, 'a.png'), 'png')
  writeFileSync(resolve(dir, 'page.html'), '<script>alert(1)</script>')
  writeFileSync(resolve(dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
  writeFileSync(resolve(dir, 'shell.php'), '<?php echo 1;')
  writeFileSync(resolve(dir, 'SHELL.PHTML'), '<?php echo 1;')
  writeFileSync(resolve(dir, 'shell.php.jpg'), '<?php echo 1;') // run as PHP where a handler maps .php by AddHandler
  writeFileSync(resolve(dir, 'page.html.txt'), '<script>alert(1)</script>')
  // the server maps .php to a handler, as a host running PHP through AddHandler does
  const conf = "sed -i -e 's/^#\\(LoadModule headers_module\\)/\\1/' -e 's/AllowOverride None/AllowOverride All/' /usr/local/apache2/conf/httpd.conf && echo 'AddHandler application/x-httpd-php .php' >> /usr/local/apache2/conf/httpd.conf && exec httpd-foreground"
  const id = execFileSync('docker', ['run', '-d', '--rm', '-p', '127.0.0.1::80', '-v', `${dir}:/usr/local/apache2/htdocs/uploads:ro`, 'httpd:2.4-alpine', 'sh', '-c', conf], { encoding: 'utf8' }).trim()
  stop.push(() => spawnSync('docker', ['stop', '-t', '0', id], { stdio: 'ignore' }))
  const port = execFileSync('docker', ['port', id, '80/tcp'], { encoding: 'utf8' }).trim().split(':').at(-1)
  const url = `http://127.0.0.1:${port}/uploads`
  for (let i = 0; i < 50; i++) { try { await fetch(`${url}/a.png`); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
  const png = await fetch(`${url}/a.png`)
  expect([png.status, png.headers.get('x-content-type-options'), png.headers.get('content-security-policy'), png.headers.get('content-disposition')]).toEqual([200, 'nosniff', 'sandbox', null])
  for (const file of ['page.html', 'logo.svg', 'page.html.txt']) expect((await fetch(`${url}/${file}`)).headers.get('content-disposition'), file).toBe('attachment')
  for (const file of ['shell.php', 'SHELL.PHTML', 'shell.php.jpg', '.htaccess']) expect((await fetch(`${url}/${file}`)).status, file).toBe(403)
  expect((await fetch(`${url}/`)).status).toBe(403) // no listing
}, 120_000)

// #1821: a site built by the published package and served by `clarusjs serve` in a process of its own, checked over
// HTTP. Some bugs live only there: in this process Vitest has already loaded the plugin's modules, so a second copy
// of one (#1816: the app's `import … from 'clarusjs/server'` next to the handler the bundle holds) goes unnoticed.
// The app resolves clarusjs as an install does: node_modules/clarusjs with the published exports, over dist/.
// Run from dist.test.ts, after it builds dist/ (a test file of its own would race that build).
import { spawn, type ChildProcess } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

export const servedSuite = () => describe('#1821: the built site, served by clarusjs serve in a process of its own', () => {
  const pkgDir = resolve(import.meta.dirname, '../..')
  const dist = resolve(pkgDir, 'dist')
  let root: string
  let child: ChildProcess | undefined
  let origin = ''
  let errors = '' // the server's stderr, shown by a failing test
  const get = (path: string, init?: RequestInit) => fetch(origin + path, { redirect: 'manual', ...init })
  const text = async (path: string, init?: RequestInit) => (await get(path, init)).text()

  beforeAll(async () => {
      root = mkdtempSync(resolve(tmpdir(), 'clarus-served-'))
    const w = (path: string, body: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), body) }

    // clarusjs as npm installs it: the published package.json (publishConfig's exports), and its built files.
    const pkg = JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf8'))
    mkdirSync(resolve(root, 'node_modules/clarusjs'), { recursive: true })
    writeFileSync(resolve(root, 'node_modules/clarusjs/package.json'), JSON.stringify({ name: 'clarusjs', version: pkg.version, type: 'module', ...pkg.publishConfig }))
    // a copy, not a link: Vite bundles a package whose real path is outside node_modules, and keeps an installed one
    // external, which is what an install gets (#1816 lives there)
    cpSync(dist, resolve(root, 'node_modules/clarusjs/dist'), { recursive: true })
    for (const dep of [...Object.keys(pkg.dependencies ?? {}), 'vite']) {
      mkdirSync(resolve(root, 'node_modules', dep, '..'), { recursive: true })
      symlinkSync(realpathSync(resolve(pkgDir, 'node_modules', dep)), resolve(root, 'node_modules', dep), 'junction')
    }
    w('package.json', JSON.stringify({ name: 'served', private: true, type: 'module' }))

    // #1816: a layout with its own loader, and a guard that imports clarusjs/server.
    w('src/pages/+layout.tscl', '<script lang="ts">\n  const { userName = null } = defProps<{ userName?: string | null }>()\n</script>\n<html lang="en">\n  <head><title>Served</title></head>\n  <body><p class="user">User: {{ userName }}</p><slot /></body>\n</html>\n')
    w('src/pages/+layout.load.ts', "export const load = () => ({ userName: 'Ada' })\n")
    w('src/pages/+guard.ts', "import { redirect, type GuardContext } from 'clarusjs/server'\nexport function guard({ url, locals }: GuardContext) {\n  if (url.searchParams.has('old')) return redirect('/')\n  ;(locals as { seen?: string }).seen = 'guard'\n}\n")
    w('src/pages/index.tscl', '@import greeting from \'~/components/greeting.tscl\'\n<h1>Home</h1>\n<greeting />\n')
    // a component with its own loader, reading what the guard put in locals
    w('src/components/greeting.load.ts', "export const load = ({ locals }: { locals: { seen?: string } }) => ({ from: locals.seen ?? 'nobody' })\n")
    w('src/components/greeting.tscl', '<script lang="ts">\n  const { from = \'\' } = defProps<{ from?: string }>()\n</script>\n<p class="greeting">Hello from {{ from }}</p>\n')
    // a page that takes its own POST, answering fail() with what was sent, and setting a cookie when it goes through
    w('src/pages/signup.load.ts', [
      "import { defineHandler, fail, redirect, type LoadContext, type Posted } from 'clarusjs/server'",
      "import { schema } from '~/schema.ts'",
      "export const POST = defineHandler({ body: schema }, ({ body, cookies }) => {",
      "  if (body.name === 'taken') return fail(409, { values: body, errors: { name: 'That name is taken.' } })",
      "  cookies.set('member', body.name, { path: '/' })",
      "  return redirect('/', 303)",
      '})',
      'export const load = ({ posted, cookies }: LoadContext) => ({ error: (posted as Posted | undefined)?.errors.name ?? \'\', member: cookies.get(\'member\') ?? \'\' })',
    ].join('\n') + '\n')
    w('src/pages/signup.tscl', '<script lang="ts">\n  const { error = \'\', member = \'\' } = defProps<{ error?: string; member?: string }>()\n</script>\n<h1>Sign up</h1>\n<p class="error">{{ error }}</p>\n<p class="member">{{ member }}</p>\n')
    // A hand-written Standard Schema (no validation library in the test): a { name: string } body.
    w('src/schema.ts', [
      'type Out = { name: string }',
      "export const schema = { '~standard': { version: 1 as const, vendor: 'test', validate: (v: unknown) => {",
      "  const name = (v as { name?: unknown } | null)?.name",
      "  return typeof name === 'string' && name ? { value: { name } as Out } : { issues: [{ message: 'name is required', path: ['name'] }] }",
      '}, types: undefined as unknown as { input: unknown; output: Out } } }',
    ].join('\n') + '\n')
    // endpoints: a checked body, files streamed to a handler, and a route limit above the site's
    w('src/pages/api/echo.ts', "import { defineHandler } from 'clarusjs/server'\nimport { schema } from '~/schema.ts'\nexport const POST = defineHandler({ body: schema }, ({ body }) => ({ hello: body.name }))\n")
    w('src/pages/api/upload.ts', [
      "import { defineHandler } from 'clarusjs/server'",
      "const body = { '~standard': { version: 1 as const, vendor: 'test', validate: (value: unknown) => ({ value: value as { doc?: unknown } }), types: undefined as unknown as { input: unknown; output: { doc?: unknown } } } }",
      'export const POST = defineHandler({',
      '  body,',
      '  bodyLimit: 3 * 1024 * 1024,',
      '  files: { async doc({ filename, stream }) { let size = 0; for await (const chunk of stream) size += chunk.length; return { filename, size } } },',
      '}, ({ body }) => ({ got: body.doc }))',
    ].join('\n') + '\n')
    // #1818: a page taking a file in its own POST, with a limit above the site's
    w('src/pages/attach.load.ts', [
      "import { defineHandler, redirect } from 'clarusjs/server'",
      "const body = { '~standard': { version: 1 as const, vendor: 'test', validate: (value: unknown) => ({ value: value as { doc?: { size: number } } }), types: undefined as unknown as { input: unknown; output: { doc?: { size: number } } } } }",
      'export const POST = defineHandler({',
      '  body,',
      '  bodyLimit: 3 * 1024 * 1024,',
      '  files: { async doc({ stream }) { let size = 0; for await (const chunk of stream) size += chunk.length; return { size } } },',
      "}, ({ body }) => redirect(`/attach?size=${body.doc?.size ?? 0}`, 303))",
      'export const load = () => ({})',
    ].join('\n') + '\n')
    w('src/pages/attach.tscl', '<h1>Attach</h1>\n')
    w('src/pages/api/small.ts', "import { defineHandler } from 'clarusjs/server'\nexport const POST = defineHandler(async ({ request }) => ({ bytes: (await request.arrayBuffer()).byteLength }))\n")
    // error pages, and pages from a second folder, under /more
    w('src/pages/404.tscl', '<h1>Not here</h1>\n')
    w('src/pages/boom.load.ts', "export const load = () => { throw new Error('boom') }\n")
    w('src/pages/boom.tscl', '<h1>Never</h1>\n')
    w('src/pages/500.tscl', '<h1>Something broke</h1>\n')
    w('src/more/extra.tscl', '<h1>Extra</h1>\n')

    const { default: clarusjs } = await import(pathToFileURL(resolve(root, 'node_modules/clarusjs/dist/vite/plugin.js')).href)
    await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ routes: { '/*': 'server' }, pages: [{ dir: 'src/pages' }, { dir: 'src/more', prefix: '/more' }] })] })).buildApp()

    if (process.env.KEEP) cpSync(resolve(root, 'dist'), process.env.KEEP, { recursive: true })
    child = spawn(process.execPath, [resolve(root, 'node_modules/clarusjs/dist/cli/index.js'), 'serve', root, '--port', '0', '--host', '127.0.0.1'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stderr!.on('data', (d) => (errors += d))
    origin = await new Promise<string>((done, fail) => {
      child!.stdout!.on('data', (d) => { const m = /at (http:\/\/\S+?)\/?\s/.exec(String(d)); if (m) done(m[1]!) })
      child!.once('exit', (code) => fail(new Error(`clarusjs serve exited (${code}): ${errors}`)))
    })
  }, 180_000)

  afterAll(() => {
    child?.kill()
  })

  test('#1816: a layout gets its loader\'s data when a guard imports clarusjs/server', async () => {
    expect(await text('/')).toContain('User: Ada')
  })

  test('a guard that imports clarusjs/server redirects', async () => {
    const res = await get('/?old')
    expect([302, 303, 307]).toContain(res.status)
    expect(res.headers.get('location')).toMatch(/\/$/)
  })

  test('a component loader runs and reads the locals the guard set', async () => {
    expect(await text('/')).toMatch(/Hello from\s*guard/)
  })

  test('a page takes its own POST: fail() renders the page again with the error, a success sets a cookie and redirects', async () => {
    const post = (name: string) => get('/signup', { method: 'POST', headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${name}` })
    const failed = await post('taken')
    expect(failed.status).toBe(409)
    expect(await failed.text()).toContain('That name is taken.')
    const ok = await post('ada')
    expect(ok.status).toBe(303)
    const cookie = ok.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/^member=ada/)
    expect(await text('/signup', { headers: { cookie: cookie.split(';')[0]! } })).toMatch(/class="member">ada</)
  })

  test('a defineHandler endpoint checks its body', async () => {
    const echo = (body: unknown) => get('/api/echo', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect(await (await echo({ name: 'Ada' })).json()).toEqual({ hello: 'Ada' })
    expect((await echo({})).status).toBe(400)
  })

  test('files stream to their handler, under a route bodyLimit above the site default; the default refuses as much elsewhere', async () => {
    const big = new Uint8Array(2 * 1024 * 1024) // 2 MB: over the site's 1 MB default, under the route's 3 MB
    const form = new FormData()
    form.append('doc', new Blob([big]), 'big.bin')
    const res = await get('/api/upload', { method: 'POST', headers: { origin }, body: form })
    expect(res.status, errors).toBe(200)
    expect(await res.json()).toEqual({ got: { filename: 'big.bin', size: big.length } })
    expect((await get('/api/small', { method: 'POST', headers: { origin }, body: big })).status).toBe(413)
    // #1818: a page's own POST gets its handler's bodyLimit too, not the site's 1 MB
    const page = await get('/attach', { method: 'POST', headers: { origin }, body: form, redirect: 'manual' })
    expect(page.status, errors).toBe(303)
    expect(page.headers.get('location')).toBe(`/attach?size=${big.length}`)
  })

  test('error pages: an unknown path gets the 404 page, a failing loader the 500 page', async () => {
    const missing = await get('/nowhere')
    expect(missing.status).toBe(404)
    expect(await missing.text()).toContain('Not here')
    const broken = await get('/boom')
    expect(broken.status).toBe(500)
    const html = await broken.text()
    expect(html).toContain('Something broke')
    expect(html).not.toContain('boom')
  })

  test('a page from a second folder is served, under the site guard', async () => {
    expect((await get('/more/extra?old')).status).toBe(302) // the site's guard runs there too (it goes by URL)
    expect(await (await get('/more/extra')).text()).toContain('Extra')
  })
})

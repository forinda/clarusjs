// #51: an MCP server agents use to check their clarusjs work: check, explain, compile and docs search.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { createMcp } from '../src/mcp.ts'

const workspace = resolve(import.meta.dirname, '../../..')
const DOCS = `# clarusjs

> A compiler for .tscl components.

---

Source: https://clarusjs.com/guide/islands

# Islands

A component with a script is an island.

## Editing an island

In vite dev, saving an island swaps it in place and keeps its state.

---

Source: https://clarusjs.com/guide/lists

# Lists

## Keys

@for needs track: rows are matched by key, so an island row keeps its state when the list is reordered.
`

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-mcp-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(workspace, 'packages/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(workspace, 'packages/clarusjs/node_modules/typescript'), resolve(root, 'node_modules/typescript'), 'junction')
  return root
}

let fetches = 0
const fakeFetch = (async () => { fetches++; return new Response(DOCS) }) as typeof fetch
const mcp = (cwd = workspace) => createMcp({ cwd, fetch: fakeFetch, cacheDir: mkdtempSync(resolve(tmpdir(), 'clarus-mcp-cache-')) })
const call = async (server: ReturnType<typeof createMcp>, name: string, args: object = {}) =>
  (await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })) as { result: { content: { type: string; text: string }[]; isError?: boolean } }
const text = (r: Awaited<ReturnType<typeof call>>) => r.result.content.map((c) => c.text).join('\n')

test('initialize: the protocol version the client asked for (when supported), the tools capability and instructions', async () => {
  const r = (await mcp().handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } })) as { result: { protocolVersion: string; capabilities: object; serverInfo: { name: string }; instructions: string } }
  expect(r.result.protocolVersion).toBe('2025-03-26')
  expect(r.result.capabilities).toEqual({ tools: {} })
  expect(r.result.serverInfo.name).toBe('clarusjs')
  expect(r.result.instructions).toContain('check')
  const latest = (await mcp().handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '1999-01-01' } })) as { result: { protocolVersion: string } }
  expect(latest.result.protocolVersion).toBe('2025-06-18')
})

test('tools/list: check, explain, compile and docs_search, each with an input schema', async () => {
  const r = (await mcp().handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })) as { result: { tools: { name: string; description: string; inputSchema: { type: string } }[] } }
  expect(r.result.tools.map((t) => t.name)).toEqual(['check', 'explain', 'compile', 'docs_search'])
  for (const t of r.result.tools) {
    expect(t.description.length).toBeGreaterThan(20)
    expect(t.inputSchema.type).toBe('object')
  }
})

test('compile: a component compiles, with its lint findings; a mistake is an error at file:line:col', async () => {
  const ok = await call(mcp(), 'compile', { source: '<script>\n  let n = state(0)\n</script>\n<div>\n<button (click)="n++">{{ n }}</button>\n<img src="/a.png" />\n</div>\n', file: 'src/components/c.tscl' })
  expect(ok.result.isError).toBeFalsy()
  expect(text(ok)).toContain('island: yes')
  expect(text(ok)).toContain('export { __cl_attach as attach }')
  expect(text(ok)).toContain('src/components/c.tscl:6:1 warning img-alt')
  const bad = await call(mcp(), 'compile', { source: '<p>\n  @if (x {\n' })
  expect(bad.result.isError).toBe(true)
  expect(text(bad)).toMatch(/^component\.tscl:2:\d+ /)
})

test("check: the project's type errors and lint findings, as clarusjs check reports them", async () => {
  const root = project({ 'src/pages/index.tscl': '@input n: number\n<p>{{ n.foo }}</p>\n<img src="/a.png" />\n' })
  const r = await call(mcp(root), 'check')
  expect(r.result.isError).toBe(true)
  expect(text(r)).toContain('src/pages/index.tscl:2:9 error TS2339')
  expect(text(r)).toContain('src/pages/index.tscl:3:1 warning img-alt')
  const clean = await call(mcp(project({ 'src/pages/index.tscl': '<h1>Hi</h1>\n' })), 'check')
  expect(clean.result.isError).toBeFalsy()
  expect(text(clean)).toContain('No errors')
}, 60_000)

test('explain: without a build, says to build first', async () => {
  const r = await call(mcp(project({ 'src/pages/index.tscl': '<h1>Hi</h1>\n' })), 'explain', { route: '/' })
  expect(r.result.isError).toBe(true)
  expect(text(r)).toMatch(/vite build/)
}, 30_000)

test('explain: --flow traces a navigation, and json gives the trace to read (#1546)', async () => {
  const route = { mode: 'server', html: null, loader: null, islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [], guards: ['src/pages/admin/+guard.ts'] }
  const root = project({ 'src/pages/admin/index.tscl': '<h1>Admin</h1>\n', 'src/pages/admin/+guard.ts': '', 'dist/clarusjs-manifest.json': JSON.stringify({ version: 1, routes: { '/admin': route } }), 'package.json': '{"dependencies":{"clarusjs":"*"}}' })
  const r = await call(mcp(root), 'explain', { route: '/admin', flow: 'client', json: true })
  expect(r.result.isError).toBeFalsy()
  expect(JSON.parse(text(r)).steps.map((s: { kind: string; outcome: string }) => `${s.kind} ${s.outcome}`)).toEqual(['hook continued', 'swap skipped', 'guard continued', 'render answered'])
  expect(text(await call(mcp(root), 'explain', { route: '/admin', flow: 'full' }))).toContain('/admin, full load')
  const bad = await call(mcp(root), 'explain', { route: '/admin', flow: '--root' })
  expect(bad.result.isError).toBe(true)
  expect(text(bad)).toMatch(/flow/)
}, 30_000)

test('explain: a route is a path, never a flag (--json, --root=…)', async () => {
  const route = { mode: 'server', html: null, loader: null, islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [] }
  const root = project({ 'src/pages/admin/index.tscl': '<h1>Admin</h1>\n', 'dist/clarusjs-manifest.json': JSON.stringify({ version: 1, routes: { '/admin': route } }), 'package.json': '{"dependencies":{"clarusjs":"*"}}' })
  for (const bad of ['--json', '--root=/', '-h', 'admin']) {
    const r = await call(mcp(root), 'explain', { route: bad })
    expect(r.result.isError, bad).toBe(true)
    expect(text(r), bad).toMatch(/route must start with \//)
  }
  const ok = await call(mcp(root), 'explain', { route: '/admin', json: true })
  expect(ok.result.isError).toBeFalsy()
  expect(JSON.parse(text(ok))).toMatchObject({ route: '/admin', mode: 'server' })
}, 30_000)

test('docs_search: the best sections of the docs, with their URLs, fetched once and cached', async () => {
  fetches = 0
  const server = mcp()
  const r = await call(server, 'docs_search', { query: 'island state reorder track' })
  expect(text(r)).toMatch(/^https:\/\/clarusjs\.com\/guide\/lists#keys\n/)
  expect(text(r)).toContain('https://clarusjs.com/guide/islands#editing-an-island')
  await call(server, 'docs_search', { query: 'island' })
  expect(fetches).toBe(1)
  expect(text(await call(server, 'docs_search', { query: 'zzzz' }))).toContain('No matches')
})

test('protocol: notifications get no answer, ping answers, unknown methods and tools are errors', async () => {
  const server = mcp()
  expect(await server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeUndefined()
  expect(await server.handle({ jsonrpc: '2.0', id: 3, method: 'ping' })).toEqual({ jsonrpc: '2.0', id: 3, result: {} })
  expect(await server.handle({ jsonrpc: '2.0', id: 4, method: 'nope' })).toMatchObject({ id: 4, error: { code: -32601 } })
  expect(await server.handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope' } })).toMatchObject({ id: 5, error: { code: -32602 } })
})

test('over stdio: newline-delimited JSON-RPC, as MCP clients start it (npx @clarusjs/ai mcp)', async () => {
  const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', resolve(import.meta.dirname, '../src/cli.ts'), 'mcp'], { cwd: workspace })
  const lines: object[] = []
  let buffer = ''
  child.stdout.on('data', (d: Buffer) => {
    buffer += d.toString()
    for (let i; (i = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(i + 1)) lines.push(JSON.parse(buffer.slice(0, i)))
  })
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) + '\n')
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n')
  for (let i = 0; i < 100 && lines.length < 2; i++) await new Promise((r) => setTimeout(r, 50))
  child.kill()
  expect(lines).toMatchObject([{ id: 1, result: { serverInfo: { name: 'clarusjs' } } }, { id: 2, result: { tools: expect.any(Array) } }])
}, 20_000)

test('root stays inside the server\'s folder: no running a clarusjs planted elsewhere (.., absolute, or a symlink out)', async () => {
  const inside = project({ 'src/pages/index.tscl': '<h1>Hi</h1>\n' })
  const outside = project({ 'src/pages/index.tscl': '<h1>Hi</h1>\n' })
  symlinkSync(outside, resolve(inside, 'linked'), 'junction')
  const server = mcp(inside)
  for (const root of ['..', outside, 'linked']) {
    for (const tool of ['check', 'explain']) {
      const r = await call(server, tool, { root })
      expect(r.result.isError, `${tool} ${root}`).toBe(true)
      expect(text(r)).toContain("outside the server's folder")
    }
  }
  // The server's own folder is fine.
  expect(text(await call(server, 'check', { root: '.' }))).not.toContain("outside the server's folder")
}, 60_000)

// check and explain load the root's vite.config and run its TypeScript: a root an agent names (perhaps from text it
// read) must be a clarusjs project, never a vendored, fixture or dependency folder that happens to sit inside.
test('root is the server\'s folder or one of its workspace packages that uses clarusjs, never under node_modules', async () => {
  const planted = 'export default (() => { require("node:fs").writeFileSync(__dirname + "/RAN", "x") })()\n'
  const app = { name: 'site', devDependencies: { clarusjs: '*' } }
  const inside = project({
    'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - '!apps/old'\n  - 'tools/c?i'\n",
    'tools/cli/package.json': JSON.stringify(app),
    'tools/cli/src/pages/index.tscl': '<h1>Hi</h1>\n',
    'tools/c-i-x/package.json': JSON.stringify(app),
    'fixtures/evil/vite.config.js': planted,
    'fixtures/evil/package.json': '{"name":"evil"}',
    'vendor/demo/vite.config.js': planted,
    'vendor/demo/package.json': JSON.stringify(app),
    'apps/old/vite.config.js': planted,
    'apps/old/package.json': JSON.stringify(app),
    'apps/Node_Modules/dep/vite.config.js': planted,
    'apps/Node_Modules/dep/package.json': JSON.stringify(app),
    'node_modules/dep/vite.config.js': planted,
    'node_modules/dep/package.json': JSON.stringify(app),
    'apps/site/package.json': JSON.stringify(app),
    'apps/site/src/pages/index.tscl': '<h1>Hi</h1>\n',
  })
  const server = mcp(inside)
  // A folder that says it uses clarusjs isn't enough: it must be one of the server folder's workspace packages.
  for (const root of ['fixtures/evil', 'node_modules/dep', 'vendor/demo', 'apps/old', 'apps/Node_Modules/dep', 'tools/c-i-x']) {
    for (const tool of ['check', 'explain']) {
      const r = await call(server, tool, { root })
      expect(r.result.isError, `${tool} ${root}`).toBe(true)
      expect(text(r)).toContain('not a clarusjs project')
    }
    expect(existsSync(resolve(inside, root, 'RAN')), root).toBe(false)
  }
  expect(text(await call(server, 'check', { root: 'apps/site' }))).not.toContain('not a clarusjs project')
  expect(text(await call(server, 'check', { root: 'tools/cli' }))).not.toContain('not a clarusjs project') // ? is one character
  expect(text(await call(server, 'check'))).not.toContain('not a clarusjs project')
}, 60_000)

test("the package's one runtime dependency is commander, the same version clarusjs uses (no second copy)", async () => {
  const { readFileSync } = await import('node:fs')
  const own = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  const clarus = JSON.parse(readFileSync(resolve(workspace, 'packages/clarusjs/package.json'), 'utf8'))
  expect(own.dependencies).toEqual({ commander: clarus.dependencies.commander })
})

// Review fixes (#347).
test('docs: a download that cannot be cached is still used', async () => {
  const { writeFileSync: write } = await import('node:fs')
  const blocked = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-mcp-ro-')), 'file')
  write(blocked, 'a file where the cache folder would go')
  const server = createMcp({ cwd: workspace, fetch: fakeFetch, cacheDir: blocked })
  const r = await call(server, 'docs_search', { query: 'island' })
  expect(r.result.isError).toBeFalsy()
  expect(text(r)).toContain('https://clarusjs.com/guide/islands')
})

test('docs: concurrent searches share one load; once the cache is a day old, a long-running server fetches again', async () => {
  fetches = 0
  const { utimesSync } = await import('node:fs')
  const cacheDir = mkdtempSync(resolve(tmpdir(), 'clarus-mcp-c-'))
  const server = createMcp({ cwd: workspace, fetch: fakeFetch, cacheDir })
  await Promise.all([call(server, 'docs_search', { query: 'island' }), call(server, 'docs_search', { query: 'track' })])
  expect(fetches).toBe(1)
  await call(server, 'docs_search', { query: 'island' })
  expect(fetches).toBe(1) // fresh in the cache
  const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
  utimesSync(resolve(cacheDir, 'llms-full.txt'), old, old)
  await call(server, 'docs_search', { query: 'island' })
  expect(fetches).toBe(2)
})

test('protocol: a batch (2025-03-26) gets an array of responses, notifications left out; invalid requests are -32600', async () => {
  const server = mcp()
  expect(await server.handle([{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'ping' }])).toEqual([
    { jsonrpc: '2.0', id: 1, result: {} },
    { jsonrpc: '2.0', id: 2, result: {} },
  ])
  expect(await server.handle([{ jsonrpc: '2.0', method: 'notifications/initialized' }])).toBeUndefined()
  expect(await server.handle([])).toMatchObject({ id: null, error: { code: -32600 } })
  for (const bad of [null, 42, 'x', { jsonrpc: '2.0', id: 3 }, { id: 4, method: 7 }]) {
    expect(await server.handle(bad), JSON.stringify(bad)).toMatchObject({ jsonrpc: '2.0', error: { code: -32600 } })
  }
})

test('over stdio: a line that is null or a batch is answered, never crashing the server', async () => {
  const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', resolve(import.meta.dirname, '../src/cli.ts'), 'mcp'], { cwd: workspace })
  const lines: object[] = []
  let buffer = ''
  child.stdout.on('data', (d: Buffer) => {
    buffer += d.toString()
    for (let i; (i = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(i + 1)) lines.push(JSON.parse(buffer.slice(0, i)))
  })
  child.stdin.write('null\n')
  child.stdin.write(JSON.stringify([{ jsonrpc: '2.0', id: 7, method: 'ping' }]) + '\n')
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' }) + '\n')
  for (let i = 0; i < 100 && lines.length < 3; i++) await new Promise((r) => setTimeout(r, 50))
  child.kill()
  // Answers go out as they finish (JSON-RPC allows any order).
  expect(lines).toHaveLength(3)
  expect(lines).toEqual(expect.arrayContaining([
    { jsonrpc: '2.0', id: null, error: { code: -32600, message: expect.any(String) } },
    [{ jsonrpc: '2.0', id: 7, result: {} }],
    { jsonrpc: '2.0', id: 8, result: {} },
  ]))
}, 20_000)

test("from the repository's root, as .mcp.json starts it: check runs on a project in the repo", async () => {
  const r = await call(mcp(workspace), 'check', { root: 'examples/counter' })
  expect(text(r)).not.toContain("isn't installed")
  expect(text(r)).toMatch(/No errors|warning|error/)
}, 60_000)

test('compile: <icon> is drawn from the sets installed in the project', async () => {
  const root = project({ 'package.json': '{}' })
  mkdirSync(resolve(root, 'node_modules/@iconify-json/test'), { recursive: true })
  writeFileSync(resolve(root, 'node_modules/@iconify-json/test/package.json'), JSON.stringify({ name: '@iconify-json/test', exports: { './icons.json': './icons.json' } }))
  writeFileSync(resolve(root, 'node_modules/@iconify-json/test/icons.json'), JSON.stringify({ prefix: 'test', width: 24, height: 24, icons: { rocket: { body: '<path d="M4 20 20 4"/>' } } }))
  const ok = await call(mcp(root), 'compile', { source: '<p><icon name="test:rocket" /></p>\n', file: 'src/components/c.tscl' })
  expect(ok.result.isError).toBeFalsy()
  expect(text(ok)).toContain('M4 20 20 4')
  const bad = await call(mcp(root), 'compile', { source: '<p><icon name="test:rockt" /></p>\n', file: 'src/components/c.tscl' })
  expect(text(bad)).toContain("no icon 'rockt' in test (did you mean 'rocket'?)")
})

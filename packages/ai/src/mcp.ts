// The clarusjs MCP server (#51): agents check their own work. Tools: check (type errors and lint), explain (where a
// built route's parts run), compile (one component, without a project), docs_search (clarusjs.com).
// MCP over stdio is newline-delimited JSON-RPC 2.0: written out here rather than with an SDK, so the package has no
// dependencies. https://modelcontextprotocol.io/specification
import { readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { relative, resolve, isAbsolute, sep } from 'node:path'
import { compile, lint, ClarusError } from 'clarusjs/compiler'
// clarusjs/icons came with built-in icons; with an older clarusjs (the peer range allows one) the server still starts,
// and <icon> is a compile error, as in the playground.
const icons = await import('clarusjs/icons').catch(() => undefined)
import { runClarus } from './clarus.ts'
import { loadDocs, search } from './docs.ts'

// This package's version (#873): src/ and dist/ both sit one folder below package.json
const VERSION: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] // newest first
// The navigations `clarusjs explain --flow` traces (#1546).
const FLOWS = ['full', 'fragment', 'back', 'client', 'endpoint']
const INSTRUCTIONS = `Tools for clarusjs (.tscl components compiled to server HTML plus small islands). After writing or changing .tscl files, run check and fix what it reports before calling the work done: it type-checks templates and scripts and runs the template lint rules. When a diagnostic has a code (CL0004) and the fix isn't plain from the message, call explain with its code: why the rule exists, a wrong and a right example. Fix it, then run check again. Use compile to see what a component turns into (and whether it ships JavaScript), explain for where a built route's parts run (or, with code, what an error code means), and docs_search to look up syntax and APIs.`

type Message = { jsonrpc: '2.0'; id?: number | string; method: string; params?: Record<string, unknown> }
type Result = { content: { type: 'text'; text: string }[]; isError?: boolean }
type Tool = { name: string; description: string; inputSchema: object; run(args: Record<string, unknown>): Result | Promise<Result> }

/** A tool call the server won't run, said to the agent as a tool error. */
class Refused extends Error {}

const reply = (text: string, isError = false): Result => ({ content: [{ type: 'text', text }], ...(isError ? { isError } : {}) })
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

/**
 * Whether `path` (relative to `base`, with /) is one of `base`'s workspace packages: a pattern of pnpm-workspace.yaml's
 * `packages:` or package.json's `workspaces` matches it, and no `!` pattern does.
 * ponytail: `*`, `**` and `?` only (no braces or character classes), which is what workspace globs use in practice.
 */
function inWorkspace(base: string, path: string): boolean {
  const patterns: string[] = []
  try {
    let list = false
    for (const line of readFileSync(resolve(base, 'pnpm-workspace.yaml'), 'utf8').split('\n')) {
      if (/^\S/.test(line)) list = /^packages:\s*$/.test(line)
      else if (list) { const m = /^\s*-\s*['"]?([^'"#]+?)['"]?\s*(#.*)?$/.exec(line); if (m) patterns.push(m[1]!) }
    }
  } catch {}
  try {
    const ws = (JSON.parse(readFileSync(resolve(base, 'package.json'), 'utf8')) as { workspaces?: string[] | { packages?: string[] } }).workspaces
    patterns.push(...(Array.isArray(ws) ? ws : ws?.packages ?? []))
  } catch {}
  const matches = (glob: string) => new RegExp(`^${glob.replace(/^\.\//, '').replace(/\/$/, '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\0').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\0/g, '.*')}$`).test(path)
  return patterns.some((p) => !p.startsWith('!') && matches(p)) && !patterns.some((p) => p.startsWith('!') && matches(p.slice(1)))
}

/** Whether `dir`'s package.json lists clarusjs as a dependency. */
function usesClarus(dir: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>
    return ['dependencies', 'devDependencies'].some((k) => pkg[k]?.clarusjs !== undefined)
  } catch {
    return false
  }
}

export type McpOptions = { cwd: string; fetch?: typeof fetch; cacheDir?: string }

/** The server's message handler: a request's response, or undefined for a notification. */
export function createMcp(options: McpOptions): { handle(message: unknown): Promise<object | undefined> } {
  // `root` comes from the agent (so possibly from text it read): only a folder inside the server's own, by real path, so
  // .. and symlinks can't lead out. The clarusjs that runs is always the server folder's.
  const rootOf = (args: Record<string, unknown>): string => {
    // .native: the casing on disk, so `apps/OLD` can't slip past `!apps/old` on a case-insensitive file system.
    const base = realpathSync.native(options.cwd)
    let root: string
    try { root = realpathSync.native(resolve(base, str(args.root) ?? '.')) } catch { throw new Refused(`root ${String(args.root)} doesn't exist`) }
    const rel = relative(base, root)
    if (rel.startsWith('..') || isAbsolute(rel)) throw new Refused(`root ${String(args.root)} is outside the server's folder (${base})`)
    // check and explain load the root's vite.config and run its TypeScript: below the server's folder, only a project
    // that uses clarusjs (its package.json says so), and nothing under node_modules (a dependency, not a project).
    // The folder's own package.json alone can't vouch for it (a downloaded example ships one): it must also be one of the
    // server folder's workspace packages. node_modules in any case (case-insensitive file systems).
    const path = rel.split(sep).join('/')
    if (rel && (rel.split(sep).some((p) => p.toLowerCase() === 'node_modules') || !inWorkspace(base, path) || !usesClarus(root))) throw new Refused(`root ${String(args.root)} is not a clarusjs project of this workspace (a package of pnpm-workspace.yaml or package.json workspaces, whose package.json lists clarusjs, not under node_modules)`)
    return root
  }
  // The checked folder as the fix command's argument, from the server's folder (where the agent runs it), quoted for a
  // shell when it needs to be; none for the server's folder itself.
  const folderArg = (root: string): string => {
    const rel = relative(realpathSync.native(options.cwd), root).split(sep).join('/')
    if (!rel) return ''
    return `${/^[\w@%+=:,./-]+$/.test(rel) ? rel : `'${rel.replaceAll("'", "'\\''")}'`} `
  }
  const cacheDir = options.cacheDir ?? resolve(homedir(), '.cache', 'clarusjs')
  let docs: Promise<string> | undefined

  const tools: Tool[] = [
    {
      name: 'check',
      description: 'Type-check and lint the clarusjs project (every .tscl file and page, and the .ts they use): errors and warnings at file:line:col, as `clarusjs check` reports them; a coded error (CL0004) names the page that explains it. Run it after editing. It loads the project\'s vite.config and TypeScript, so it runs only on the server\'s folder or one of its workspace packages that uses clarusjs.',
      inputSchema: { type: 'object', properties: { root: { type: 'string', description: "The server's folder (the default) or one of its workspace packages whose package.json lists clarusjs" } } },
      async run(args) {
        const root = rootOf(args)
        const run = await runClarus(['check', root, '--json'], options.cwd)
        if (run.stopped) return reply(run.stderr, true) // what it printed before that is partial, even if it parses
        // id and url: a coded error's (#2076), and related and fix (#2076 P4), as `clarusjs check` gives them since 0.44.4
        let diagnostics: { file: string; line: number; column: number; severity: string; code: string; message: string; id?: string; url?: string; related?: { file: string; line: number; column: number; label: string }[]; fix?: unknown[] }[]
        try { diagnostics = JSON.parse(run.stdout) } catch { return reply(run.stderr || run.stdout || 'clarusjs check failed', true) }
        if (!diagnostics.length) return reply('No errors.')
        const lines = diagnostics.map((d) => [
          `${d.file}:${d.line}:${d.column} ${d.severity} ${d.code}: ${d.message}`,
          ...(d.related ?? []).map((r) => `  note: ${r.label}, ${r.file}:${r.line}:${r.column}`),
          ...(d.fix?.length ? [`  fix: npx clarusjs check ${folderArg(root)}--fix applies it`] : []),
          ...(d.id && d.url ? [`  ${d.id}: explain with code ${d.id}, or ${d.url}`] : []),
        ].join('\n'))
        const errors = diagnostics.filter((d) => d.severity === 'error').length
        return reply(`${lines.join('\n')}\n\n${errors} errors, ${diagnostics.length - errors} warnings`, errors > 0)
      },
    },
    {
      name: 'explain',
      description: "Where each part of a built route runs: rendering (build, server, browser), data, islands with their size and attach mode, JavaScript and CSS. With flow, one navigation to the route step by step (full load, fragment, back, client route, or a request as fetch() makes it): where each step runs (browser, host, server), what it is (hook, handle, guard, load, layout-load, render, swap, attach, file, endpoint), its file, and whether it went on or answered; for questions like \"is this page guarded on client navigation?\". Needs `vite build` first. Without a route, lists the routes. Or, with code, what an error code from check means (CL0004): why the rule exists, a wrong and a right example, and the fix; no build needed.",
      inputSchema: {
        type: 'object',
        properties: {
          route: { type: 'string', description: 'A route such as /guide/intro' },
          code: { type: 'string', description: 'An error code from check, such as CL0004 (instead of route)' },
          flow: { type: 'string', enum: FLOWS, description: 'Trace one navigation of this kind to the route' },
          json: { type: 'boolean', description: 'The answer as JSON (the manifest entry, or with flow the trace: { route, flow, steps: [{ where, kind, file, outcome }] })' },
          root: { type: 'string', description: "The project's folder, inside the server's folder" },
        },
      },
      async run(args) {
        // An error code (#2076): its explanation, shipped in the clarusjs package, so no build is needed
        if (args.code !== undefined) {
          // Checked as given: an empty or non-string code is refused too, never taken for no code
          const code = typeof args.code === 'string' ? args.code : ''
          if (!/^cl\d{4}$/i.test(code)) throw new Refused('code is an error code from check: CL and four digits, such as CL0004')
          if (args.route !== undefined || args.flow !== undefined) throw new Refused('give code or route, not both (flow goes with a route)')
          const run = await runClarus(['explain', ...(args.json === true ? ['--json'] : []), '--root', rootOf(args), '--', code], options.cwd)
          if (run.stopped) return reply(run.stderr, true)
          return run.status ? reply(run.stderr.trim() || run.stdout.trim(), true) : reply(run.stdout.trim())
        }
        const flow = str(args.flow)
        if (flow !== undefined && !FLOWS.includes(flow)) throw new Refused(`flow must be one of ${FLOWS.join(', ')}`)
        const route = str(args.route)
        // A route is a path: one starting with - would be read as a flag. Options first, then -- and the route.
        if (route !== undefined && !route.startsWith('/')) throw new Refused('route must start with / (a path such as /guide/intro)')
        const run = await runClarus(['explain', ...(flow ? ['--flow', flow] : []), ...(args.json === true ? ['--json'] : []), '--root', rootOf(args), ...(route ? ['--', route] : [])], options.cwd)
        if (run.stopped) return reply(run.stderr, true)
        return run.status ? reply(run.stderr.trim() || run.stdout.trim(), true) : reply(run.stdout.trim())
      },
    },
    {
      name: 'compile',
      description: "Compile one .tscl component without a project: whether it is an island (ships JavaScript), its server and client output, compile warnings and template lint findings. A mistake comes back as an error at file:line:col.",
      inputSchema: { type: 'object', properties: { source: { type: 'string', description: 'The .tscl text' }, file: { type: 'string', description: 'Its path, for messages (default component.tscl)' } }, required: ['source'] },
      run(args) {
        const source = str(args.source) ?? ''
        const file = str(args.file) ?? 'component.tscl'
        try {
          // <icon> names, from the sets installed in the project (as if the file were in it).
          const icon = icons && ((name: string) => icons.resolveIcon(name, resolve(options.cwd, file)))
          const server = compile(source, { file, target: 'server', clientUrl: `/${file}?import`, icon }) // the island's chunk URL, as in dev
          const client = compile(source, { file, target: 'client', icon })
          const notes = [
            ...client.warnings.map((w) => `${w.message.replace(/^(\S+:\d+:\d+) /, '$1 warning: ')}`),
            ...lint(source, file).map((m) => `${file}:${m.line}:${m.column} ${m.severity} ${m.rule}: ${m.message}`),
          ]
          return reply([
            `island: ${client.stateful ? 'yes (ships JavaScript)' : 'no (HTML only)'}`,
            notes.length ? notes.join('\n') : 'No warnings.',
            `--- server module ---\n${server.code}`,
            ...(client.stateful ? [`--- client module ---\n${client.code}`] : []),
          ].join('\n\n'))
        } catch (err) {
          if (err instanceof ClarusError) return reply(err.message, true)
          throw err
        }
      },
    },
    {
      name: 'docs_search',
      description: 'Search the clarusjs docs (clarusjs.com): template syntax, islands, signals, routing, data, forms, the CLI and Vite options. Returns the best sections with their URLs.',
      inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to look for, such as "@for track" or "load() cookies"' }, limit: { type: 'number', description: 'How many sections (default 5)' } }, required: ['query'] },
      async run(args) {
        // Shared by searches running at once, then let go: the next one asks loadDocs, whose cache decides when to fetch.
        docs ??= loadDocs(options.fetch ?? fetch, cacheDir).finally(() => { docs = undefined })
        let full: string
        try { full = await docs } catch (err) { return reply(`Couldn't load the docs: ${(err as Error).message}`, true) }
        const found = search(full, str(args.query) ?? '', typeof args.limit === 'number' ? args.limit : 5)
        if (!found.length) return reply('No matches. Try other words, or browse https://clarusjs.com/llms.txt.')
        return reply(found.map((s) => `${s.url}\n${s.text.trim().slice(0, 1500)}`).join('\n\n---\n\n'))
      },
    },
  ]

  const invalid = (id: unknown) => ({ jsonrpc: '2.0', id: typeof id === 'string' || typeof id === 'number' ? id : null, error: { code: -32600, message: 'Invalid Request' } })

  /** One message: a request's response, or undefined for a notification. */
  async function one(raw: unknown): Promise<object | undefined> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid(null)
    const message = raw as Partial<Message>
    if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') return invalid(message.id)
    const { id, method, params = {} } = message as Message
    if (id === undefined) return undefined // a notification
    const ok = (result: object) => ({ jsonrpc: '2.0', id, result })
    const fail = (code: number, text: string) => ({ jsonrpc: '2.0', id, error: { code, message: text } })
    try {
      return await request(method, params, ok, fail)
    } catch (err) {
      return fail(-32603, `Internal error: ${(err as Error).message}`)
    }
  }

  async function request(method: string, params: Record<string, unknown>, ok: (result: object) => object, fail: (code: number, text: string) => object): Promise<object> {
    if (method === 'initialize') {
      const asked = str(params.protocolVersion)
      return ok({
        protocolVersion: asked && VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'clarusjs', version: VERSION },
        instructions: INSTRUCTIONS,
      })
    }
    if (method === 'ping') return ok({})
    if (method === 'tools/list') return ok({ tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) })
    if (method === 'tools/call') {
      const tool = tools.find((t) => t.name === params.name)
      if (!tool) return fail(-32602, `Unknown tool: ${String(params.name)}`)
      try {
        return ok(await tool.run((params.arguments ?? {}) as Record<string, unknown>))
      } catch (err) {
        return ok(reply(err instanceof Refused ? err.message : `${tool.name} failed: ${(err as Error).message}`, true))
      }
    }
    return fail(-32601, `Method not found: ${method}`)
  }

  return {
    /** A message, or a batch of them (protocol 2025-03-26): an array of the responses, notifications left out. */
    async handle(message) {
      if (!Array.isArray(message)) return one(message)
      if (!message.length) return invalid(null)
      const responses = (await Promise.all(message.map(one))).filter((r) => r !== undefined)
      return responses.length ? responses : undefined
    },
  }
}

/** Serve over stdio: one JSON-RPC message per line in, one per line out. Logs go to stderr (stdout is the protocol). */
export function serveStdio(options: McpOptions): void {
  const server = createMcp(options)
  let buffer = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk: string) => {
    buffer += chunk
    for (let i; (i = buffer.indexOf('\n')) >= 0; ) {
      const line = buffer.slice(0, i).trim()
      buffer = buffer.slice(i + 1)
      if (!line) continue
      let message: unknown
      try { message = JSON.parse(line) } catch {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n')
        continue
      }
      server.handle(message).then(
        (response) => { if (response) process.stdout.write(JSON.stringify(response) + '\n') },
        (err) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: `Internal error: ${(err as Error).message}` } }) + '\n'),
      )
    }
  })
}

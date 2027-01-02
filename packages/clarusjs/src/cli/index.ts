#!/usr/bin/env node
import { existsSync } from 'node:fs'
// The clarusjs command line. Node only: nothing here is reachable from a browser bundle.
// Each command loads its modules when it runs (#1801): `serve` runs a built site where a production install has no vite,
// so nothing loaded at startup may import it. test/dist.test.ts walks this file's static imports.
import { Command } from 'commander'
import type { Flow } from './explain.ts'

const program = new Command('clarusjs').description('clarusjs: clear, compiled views')

program
  .command('check')
  .description('type-check and lint every .tscl file under src/ and every page (Markdown pages too), reporting each finding where it is written')
  .argument('[dir]', 'project folder', '.')
  .option('--json', 'print diagnostics as JSON')
  .option('--strict', 'fail on lint warnings too')
  .option('--fix', 'apply lint fixes to the .tscl files (wrapping a component\'s several roots in a <div>, …) before checking')
  .action(async (dir: string, options: { json?: boolean; strict?: boolean; fix?: boolean }) => {
    // A folder that isn't there is said, not made (#2028)
    // (--json still prints its list, empty: #2028 review)
    if (!existsSync(dir)) { console.error(`clarusjs check: no folder ${dir}`); if (options.json) console.log('[]'); process.exitCode = 1; return }
    try {
      // The page sources (Markdown, …), Vite aliases and lint settings from the app's Vite config, as the build sees them.
      // With --json, stdout is the diagnostics only: what an imported plugin module logs goes to stderr.
      // ponytail: console only; a module writing to process.stdout directly still reaches it.
      const log = console.log
      if (options.json) console.log = console.error
      const [{ loadProject }, { check }, { writeEnvTypes, writePluginTypes }] = await Promise.all([import('./project.ts'), import('./check.ts'), import('../vite/env.ts')])
      const project = await loadProject(dir, { clashes: true }).finally(() => { console.log = log })
      // The env option's types too (.clarusjs/env.d.ts), as dev and build write them: a fresh clone checks the same.
      // Without the option, a file declaring none (#2125), as they write it too.
      writeEnvTypes(dir, project.env, project.envDeclared)
      // What plugins provide (.clarusjs/plugins.d.ts), typed for the app as the build writes it.
      writePluginTypes(dir, project.provides)
      if (project.setupError) console.error(`clarusjs: a plugin's setup failed, so the values it provides aren't typed: ${project.setupError}`)
      const result = check({ root: dir, ...project, strict: options.strict, fix: options.fix })
      // With --json, stdout is the diagnostics only: the files it rewrote go to stderr.
      for (const file of result.fixed ?? []) (options.json ? console.error : console.log)(`fixed ${file}`)
      if (options.json) console.log(result.json)
      // Nothing checked (#873): said on stderr, so --json's stdout stays the diagnostics
      if (!result.diagnostics.length && result.exitCode) console.error(result.text)
      else if (options.json) return void (process.exitCode = result.exitCode)
      else if (result.diagnostics.length) {
        const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
        const errors = result.diagnostics.filter((d) => d.severity === 'error').length
        console.log(result.text)
        console.log(`\n${[errors && count(errors, 'error'), result.diagnostics.length - errors && count(result.diagnostics.length - errors, 'warning')].filter(Boolean).join(', ')}`)
      } else console.log('No errors.')
      process.exitCode = result.exitCode
    } finally {
      // A plugin module check imports may leave a timer or socket open (a pool): exit once the output is flushed (a slow
      // pipe keeps writes pending after console.log returns). Unref'd, so it fires only when something else is keeping
      // the process alive.
      process.stdout.write('', () => process.stderr.write('', () => setTimeout(() => process.exit(), 1000).unref()))
    }
  })

program
  .command('explain')
  .description('explain where each part of a built route runs (rendering, data, islands, JavaScript and CSS), or what an error code means')
  .argument('[route]', 'a route such as /guide/intro, or an error code such as CL0004; without one, every route is listed')
  .option('--root <dir>', 'project folder', '.')
  .option('--json', 'print the route manifest entry (or, with --flow, the trace) as JSON')
  .option('--flow <kind>', 'trace one navigation to the route, step by step: full, fragment, back, client or endpoint')
  .action(async (route: string | undefined, options: { root: string; json?: boolean; flow?: Flow }) => {
    // An error code (#2076): its explanation, shipped in the package
    const { isCode, explainCode } = await import('./explain-code.ts')
    if (isCode(route)) {
      const result = explainCode(route)
      if (result.exitCode) console.error(result.text)
      else process.stdout.write(options.json ? result.json + '\n' : result.text)
      process.exitCode = result.exitCode
      return
    }
    // The route folders (#1620) from the Vite config, as check reads them; only to name a route's source file.
    const [{ loadProject }, { explain }] = await Promise.all([import('./project.ts'), import('./explain.ts')])
    // And the build's output folder (#2079): explain reads the built site there.
    const { folders, outDir } = await loadProject(options.root)
    const result = explain({ root: options.root, route, flow: options.flow, folders: route === undefined ? undefined : folders, outDir })
    if (result.exitCode) console.error(result.text)
    else console.log(options.json ? result.json : result.text)
    process.exitCode = result.exitCode
  })

program
  .command('migrate')
  .description('move @input, @model and @event (and @type, @interface, @import type) into each component\'s <script lang="ts"> as defProps(), defModel() and defEvents(); reads of an input become props.name; and rename the old factories (props(), model(), events(), context()) to their new names; in vite.config, the deprecated adapter option becomes its @clarusjs/deploy plugin. Without --write it only lists what would change')
  .argument('[paths...]', '.tscl files or folders (default: src)', ['src'])
  .option('--write', 'write the changed files')
  .action(async (paths: string[], options: { write?: boolean }) => {
    const { migrateFiles } = await import('./migrate-files.ts')
    const result = migrateFiles(paths, !!options.write)
    for (const file of result.changed) console.log(`${options.write ? 'migrated' : 'would migrate'} ${file}`)
    for (const note of result.notes) console.log(`note: ${note}`)
    if (!result.changed.length) console.log('Nothing to migrate.')
    else if (!options.write) console.log('\nRun again with --write to change them, then clarusjs check.')
  })

program
  .command('mapper', { hidden: true }) // TypeScript starts it; not a command people run (1.0: hidden, free to change)
  .description('the TypeScript 7.1 content mapper for .tscl files (TypeScript starts it; see https://clarusjs.com/guide/editor)')
  .action(async () => (await import('./mapper.ts')).serve())

program
  .command('serve')
  .description('serve a built site (vite build first) on Node: its files, server routes and _headers; for any Node host or a container')
  .argument('[dir]', 'project folder', '.')
  .option('--port <port>', 'port (default: $PORT, else 3000)')
  .option('--host <host>', 'interface (default: $HOST, else 0.0.0.0)')
  .option('--origin <url>', "the site's public address, the origin of request URLs (default: $ORIGIN, else site.url, else the Host header)")
  .option('--allowed-hosts <hosts>', 'without an origin, Host names served besides localhost and IPs: a,.b (subdomains), * (any); default: $ALLOWED_HOSTS')
  .option('--no-compress', "don't compress responses as they're sent (br, gzip), for a proxy in front that does; a build's .br/.gz copies still are")
  .action(async (dir: string, options: { port?: string; host?: string; origin?: string; allowedHosts?: string; compress?: boolean }) => {
    const hosts = options.allowedHosts
    const allowedHosts = hosts === undefined ? undefined : hosts === '*' || hosts === 'true' ? true : hosts.split(',')
    // A setup error (no build yet, a bad BODY_LIMIT) is a message, not an unhandled rejection's stack.
    const { serve, stop } = await import('../node/serve.ts')
    // Named as given (--port 0.5, not NaN) when it isn't a whole number; serve() checks the range (#2004 review)
    if (options.port !== undefined && !/^\d+$/.test(options.port)) {
      console.error(`clarusjs serve: port ${JSON.stringify(options.port)} is not a port: a whole number from 0 to 65535`)
      process.exitCode = 1
      return
    }
    const server = await serve({ root: dir, port: options.port === undefined ? undefined : Number(options.port), host: options.host, origin: options.origin, allowedHosts, ...(options.compress === false ? { compress: false } : {}) })
      .catch((err: Error) => { console.error(err.message); process.exitCode = 1 })
    if (!server) return
    const address = server.address()
    console.log(`clarusjs: serving ${dir} at http://${typeof address === 'object' && address ? `${address.address === '0.0.0.0' ? 'localhost' : address.address}:${address.port}` : address}/`)
    // A container stops with SIGTERM: finish the requests in flight and the waitUntil() work still going, then exit.
    for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => void stop(server).then(() => process.exit(0)))
  })

program.parse()

// The clarusjs Vite plugin: a thin adapter around the compiler.
// Server environment gets render(), client environment gets attach(). Dev requests go through the fetch handler.
// This file is the plugin object: its options, the files it reads, and its small hooks. The rest, by concern:
//   options.ts       the options and exported types        shared.ts     entry names, dev URLs, scope ids
//   graph.ts         each page's layouts, components, CSS    styles.ts     component CSS (per component in dev)
//   server-entry.ts  the server entry module                hmr.ts        what an edit sends the browser
//   dev-server.ts    pages through the server entry in dev  build-app.ts  vite build: client, server, prerender, …
//   preview.ts       vite preview, as a static host serves  output.ts     sitemap markers, compression, --watch
//   (browser, dev only: runtime/hot.ts swaps an edited island, runtime/dev.ts morphs a re-rendered page in place)
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { serverOnly, serverOnlyMessage } from './server-only.ts'
import { createLogger, isFileLoadingAllowed, loadEnv, normalizePath, type Plugin, type UserConfig, type ViteDevServer } from 'vite'
import { compile, ClarusError } from '../compiler/index.ts'
import { COMPONENT_DIRS, componentIndex } from '../compiler/components.ts'
import { componentNames, shippingPackages } from './libraries.ts'
import type { ComponentNames } from '../compiler/components.ts'
import { documentIn, documentIslandMessage, findClarusFiles, refuseQueryNames, packageOf as packageOfFile, reachableComponents, unresolvedMessage } from './build.ts'
/**
 * Bare imports of packages' components, to pre-bundle (#1166); other packages' as `pkg > dep`. ponytail: a pattern,
 * not the parser.
 * @internal
 */
export function packageImports(parts: readonly (readonly [pkg: string, file: string])[]): string[] {
  const out = new Set<string>()
  for (const [pkg, file] of parts) {
    let source: string
    try { source = readFileSync(file, 'utf8') } catch { continue }
    // Script imports, and @import directives (at a line's start) of modules
    // (comments out: `from /* c */ 'x'`; a <style>'s CSS @import is no module)
    const texts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').replace(/(^|[;\n])\s*import\b/g, '$1@import'))
    for (const text of [...texts, source.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')]) {
      for (const [, kind, spec] of text.matchAll(/(?:^|[;\n])[ \t]*@import\s+(type\s)?(?:[\w$*{}\s,]+?\s+from\s*)?['"]([^'"]+)['"]/g)) {
        if (kind || /^[./]|^(clarusjs|virtual:)(\/|$)|\.(tscl|css|scss|sass|less|styl)$/.test(spec!)) continue
        out.add(spec === pkg || spec!.startsWith(pkg + '/') ? spec! : `${pkg} > ${spec}`)
      }
    }
  }
  return [...out].sort()
}
export { packageOf } from './build.ts'
/** Newest commit time (unix seconds) of every file under a folder, from one `git log` (themes use it for "last updated"). */
export { gitDates } from './sitemap.ts'
import { loadServerEnv, releaseServerEnv, writeEnvTypes, writePluginTypes, type EnvOption } from './env.ts'
import { checkContracts, contractAliases, loadContracts } from './env-contracts.ts'
import { pluginReport } from './plugin-report.ts'
import { envDeclared, type EnvContract } from '../env.ts'
import { projectAliases, type Alias } from './aliases.ts'
import { devtoolsApi } from './devtools.ts'
import { checkModes, checkPattern, modeFor, type ModeTable } from '../server/modes.ts'
import { isPageFile, routeFromFile } from '../server/handler.ts'
import { folderOf } from '../server/folders.ts'
import { resolveFolders } from './folders.ts'
import { ENTRY, OWN_ENTRY, VIEWS_ENTRY, LOADER_ENTRY, ROUTER_ENTRY, NAV_ENTRY, CHUNK_TOKEN, clientOut, serverOut, clientUrlFor, entryName, here, iconsFor, iconModulesFor, pluginsOf, real, forgetReal, renderEntry, fillEntry, scopeFor, sourceName } from './shared.ts'
// The browser app's module, as Vite names it (forward slashes on every platform).
const APP = real(here('../runtime/app')).replace(/\\/g, '/')
import { clientPages, componentLoaderOf, id as fileId, isStateful, layoutFillsOf, layoutsFor, layoutSlotsOf, layoutWarnings, parentLayoutsFor, pageGraph, viewGraph, viewSheets, parseFile, rowFills, importedFile, type Files } from './graph.ts'
import { isIsland } from '../compiler/ir.ts'
import { componentCss, STYLE_SUFFIX, styleGroups, styleOrder, writeStyles, quietLogger } from './styles.ts'
import { progress, type Progress, type ProgressOptions } from './output.ts'
import { routeEndpointFiles, segmentWarnings, serverEntry, viewsEntry } from './server-entry.ts'
import { exportsDefault } from '../check/endpoint-exports.ts'
import { appRoutes, componentDirWarnings, engineWarnings, entryCaseProblem, entryFileProblem, entryNameProblem, entryProblems, exportProblems, folderLayoutWarnings, optionWarnings, publicPaths, sharedPathWarnings } from './option-checks.ts'
import { hotUpdate, styleEdits } from './hmr.ts'
import { buildApp } from './build-app.ts'
import { setupPlugins, type PluginState } from '../plugin.ts'
import { frozenCopy, mergeOptions } from './merge-options.ts'
import { configurePreview } from './preview.ts'
import { configureDev, devManifest } from './dev-server.ts'
import type { ClarusOptions, Source, SourceContext } from './options.ts'
export type { ApiFolder, ApiOptions, ClarusOptions, Engine, LinkLevel, PagesFolder, Source, SourceContext } from './options.ts'
export type { HeadTag } from '../server/head.ts'
export { clientUrlFor } from './shared.ts'









type Converted = { code: string; route: string; out: string; deps: Map<string, number> }
// One vite build's conversions, shared by the plugins Vite makes for it: it evaluates the config again for each
// environment (a new plugin and a new source each time), and a large Markdown site converted every page three times.
// Keyed by the source as written (its extension and toTscl), so a source that converts differently has its own. Cleared
// when the build's buildApp ends.
// ponytail: a build that fails before buildApp leaves it to the next build in the same process; entries still check
// their text, route and included files, so only a source whose output depends on more than its code would be stale.
// The runtime as a ?render module sees it in the browser (#833): the real one, with `browser` false and effect() and
// onDispose() doing nothing (#1484).
const RENDER_RUNTIME = '\0cl-render-runtime:'
// A <link rel="preload">'s relative href, imported by the compiler (#1023)
const PRELOAD = '?cl-preload'

/** A compile error or warning as Vite says it (#2076): the message, then, when it has a code, where that's explained. */
const coded = (err: ClarusError): string => err.code ? `${err.message}\nsee clarusjs explain ${err.code}, or https://clarusjs.com/errors/${err.code}` : err.message
let buildConversions: Map<string, Converted> | undefined
// One vite build's warnings already said, shared as buildConversions is (#2238: `vite build` evaluates the config per
// environment, and each new plugin said them again). Cleared when the build's buildApp ends.
let buildSaid: Set<string> | undefined
// One vite build's component list and client entries, from the config hook's first run, for the runs Vite makes per
// environment (#887: each spent 1–2 s on the docs reading, styling and checking every component again). Used only while
// the options, src/'s listing and every file it read are unchanged; cleared when the build's buildApp ends.
let buildInputs: { key: string; src: string; read: Map<string, number>; listed: string[]; input: Record<string, string> } | undefined

/**
 * The clarusjs Vite plugin: compiles `.tscl` files, serves pages in development, and on `vite build` builds the
 * browser code, the server and the prerendered pages.
 * @example
 * ```ts
 * // vite.config.ts
 * import { defineConfig } from 'vite'
 * import clarusjs from 'clarusjs/vite'
 *
 * export default defineConfig({
 *   plugins: [clarusjs({ routes: { '/account/*': 'server' }, fragments: true })],
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#clarusjs
 */
export default function clarusjs(options: ClarusOptions = {}): Plugin {
  // The app's options, and a copy plugins' options are merged into after their setup (ctx.extend): the argument stays
  // as written. modes, sources and extensions are updated in place then.
  // The app's env contract module (env: './src/env.ts'), apart from the env lists everything else reads.
  const envModule = typeof options.env === 'string' ? options.env : undefined
  const app = envModule ? { ...options, env: undefined } : options
  options = { ...app }
  const modes: ModeTable = { ...options.routes }
  const sources = [...(options.sources ?? [])]
  // The checks run on the app's options now (errors at once) and again on the merged ones.
  const checkOptions = () => {
    checkModes(modes)
    options.layouts?.forEach(({ layout, include, exclude }, i) => {
      if (!/^\.?\//.test(layout)) throw new Error(`clarusjs: layouts[${i}].layout "${layout}" must be a path from the app root, such as '/src/layouts/site.tscl'`)
      // As routes' (#847): a config written in JavaScript isn't type-checked.
      for (const [key, list] of [['include', include], ['exclude', exclude]] as const) {
        if (list === undefined) continue
        if (!Array.isArray(list)) throw new Error(`clarusjs: layouts[${i}].${key} must be a list of route patterns, such as ['/docs/*']`)
        for (const pattern of list) checkPattern(pattern, `layouts[${i}].${key} pattern`)
      }
    })
    for (const src of sources) {
      if (!/^\.[\w-]+$/.test(src.extension)) throw new Error(`clarusjs: a source extension must look like ".md", got "${src.extension}"`)
      if (src.extension === '.tscl') throw new Error('clarusjs: .tscl files are compiled directly; a source needs its own extension')
    }
    // #2120: template engines, for server views
    const engineFor = new Map<string, string>()
    options.engines?.forEach((e, i) => {
      if (engineFor.has(e.extension)) throw new Error(`clarusjs: engines lists ${e.extension} twice (${engineFor.get(e.extension)} and ${e.module}): one engine renders an extension`)
      engineFor.set(e.extension, e.module)
      if (!/^\.[\w-]+$/.test(e.extension)) throw new Error(`clarusjs: an engine extension must look like ".ejs", got "${e.extension}"`)
      if (e.extension === '.tscl') throw new Error('clarusjs: .tscl files are compiled directly; an engine needs its own extension')
      if (sources.some((s) => s.extension === e.extension)) throw new Error(`clarusjs: ${e.extension} is a page source's extension; an engine needs its own`)
      if (typeof e.module !== 'string' || !e.module) throw new Error(`clarusjs: engines[${i}] (${e.extension}) needs a module: the file whose default export renders a template`)
    })
  }
  checkOptions()
  if (options.site && !/^https?:\/\/[^/]/.test(options.site.url)) throw new Error(`clarusjs: site.url must be an absolute http(s) URL, got "${options.site.url}"`)
  // #852·4: the card image's object form, checked here rather than written into every page as a broken tag
  const card = options.site?.image
  if (card && typeof card === 'object') {
    // one with a scheme is a full URL with a host (#1872 review: 'https://' alone isn't)
    if (typeof card.url !== 'string' || !card.url || (/^[a-z][\w+.-]*:/i.test(card.url) && !(URL.canParse(card.url) && new URL(card.url).host))) throw new Error('clarusjs: site.image.url must be a URL or a path from the site\'s root')
    for (const k of ['width', 'height'] as const) if (card[k] !== undefined && !(Number.isInteger(card[k]) && card[k]! > 0)) throw new Error(`clarusjs: site.image.${k} must be a whole number of pixels, got ${card[k]}`)
  }
  checkHeadTags(options.head?.tags)
  const extensions = ['.tscl', ...sources.map((src) => src.extension)]
  // The route folders (#1620): page folders first, then the API folders. `inPages`: a path from the root is in a page folder.
  const folders = resolveFolders(options)
  const pageFolders = folders.filter((f) => !f.api)
  const inPages = (rel: string) => !!folderOf(rel, pageFolders)
  // A file's path from the root as the page folders spell it: Vite reads a linked package's at its real path (#2087).
  const fromRoot = (root: string, file: string) => {
    const rel = relative(root, file).split(sep).join('/')
    if (inPages(rel)) return rel
    for (const f of pageFolders) {
      const dir = normalizePath(real(resolve(root, f.dir))) + '/'
      if (normalizePath(file).startsWith(dir)) return f.dir + '/' + normalizePath(file).slice(dir.length)
    }
    return rel
  }
  // A page file fromRoot found only by its folder's real path: one in a linked package.
  const linkedPage = (file: string) => !inPages(relative(root, file).split(sep).join('/')) && inPages(fromRoot(root, file))
  // Component files of every kind, read as .tscl text (a source's output, or the file itself).
  // Page sources only apply under src/pages: elsewhere (src/parts, …) their files are plain files, not components.
  // The project's path aliases (set in the config hook, once the root and Vite's own aliases are known).
  let aliases: Alias[] = []
  const iconReaders = new Map<string, Set<string>>() // an icon map's module → the components that read it (#2135)
  // Components other plugins name (api.clarusComponents(root)): a docs theme's replacement for one of its parts, which
  // no page imports by path. Found like those under src/, so their styles and islands are built. Set in config.
  let extra: (appRoot: string) => string[] = () => []
  // How long the config hook's first run took to read every component, for the build's closing line.
  let readMs = 0
  // Warnings already said (configResolved runs per environment in a build): in a build, the build's (#2238)
  let said = new Set<string>()
  // The server build's pages, counted as they compile (vite build).
  let compiling: Progress | undefined
  // A source's output per file (markdown → .tscl is the slow part of a big site): the page graph, layouts, reachable
  // components, styles and the transform all read a page, so it's converted once, and again when its text or a file it
  // included (addDependency) changes.
  const converted = new Map<string, Converted>()
  // vite build: the conversions are the build's, shared with the other plugins Vite makes for it (set in config).
  let building = false
  let preview = false
  const mtime = (file: string) => { try { return statSync(file).mtimeMs } catch { return -1 } }
  const convert = (src: Source, code: string, file: string, context: SourceContext): string => {
    // One key per file, however it's named: files found on disk keep the project's path as given (a symlink, a Windows
    // short name like RUNNER~1, backslashes) while Vite's ids are real forward-slash paths
    const cache = building ? (buildConversions ??= new Map()) : converted
    const key = building ? `${src.extension}\0${src.toTscl.toString()}\0${normalizePath(real(file))}` : normalizePath(real(file))
    const hit = cache.get(key)
    if (hit && hit.code === code && hit.route === context.route && [...hit.deps].every(([dep, time]) => mtime(dep) === time)) {
      for (const dep of hit.deps.keys()) context.addDependency(dep)
      return hit.out
    }
    const deps = new Map<string, number>()
    const out = src.toTscl(code, file, { ...context, addDependency: (dep) => { deps.set(dep, mtime(dep)); context.addDependency(dep) } })
    cache.set(key, { code, route: context.route, out, deps })
    return out
  }
  const names = new Map<string, ComponentNames | undefined>()
  // Folder walks, kept until a file is added or removed (forget): a build walked src 17 times (#889).
  const walks = new Map<string, string[]>()
  const files: Files = {
    find: (dir) => {
      // One walk however the folder is spelled (Windows: a short name, backslashes); paths given back in the caller's.
      const key = normalizePath(real(dir))
      if (!walks.has(key)) walks.set(key, findClarusFiles(dir, extensions).map((f) => relative(dir, f)))
      // Components and pages only: a page source's file outside the page folders (src/parts/c#.note) is no module (#2018 review)
      return refuseQueryNames(dir, walks.get(key)!.map((f) => join(dir, f)).filter((f) => f.endsWith('.tscl') || pageFolders.some((p) => normalizePath(f).includes(`/${p.dir}/`))))
    },
    folders,
    pages: (root) => pageFolders.flatMap((p) => files.find(resolve(root, p.dir))).filter((f) => isPageFile(f.split(sep).join('/'))),
    layouts: (file, root) => layoutsFor(root, file, options.layouts ?? [], folders),
    compileOptions: (file, root) => {
      // A page's folder and config layouts (#456), by its path in its folder (a linked package's page: #2087).
      const page = resolve(root, fromRoot(root, file))
      const layouts = files.layouts(page, root)
      // A folder layout's own fills go to the layouts around it (#850 P2).
      const parentLayouts = layouts ? undefined : parentLayoutsFor(root, page, options.layouts ?? [], folders)
      return {
        file: fileId(file), // one name in every build, however the file was reached (#1742)
        scope: scopeFor(root, file),
        collapseWhitespace: command === 'build' && options.collapseWhitespace !== false,
        layouts,
        layoutSlots: layoutSlotsOf(root, layouts ?? parentLayouts, files),
        layoutFills: layoutFillsOf(root, layouts, files),
        parentLayouts,
        components: files.names(root),
        iconModule: iconModulesFor(file, () => aliases), // #2135
        // Vite's base for root-relative URL attributes (a CDN base: page links stay as they are)
        base: /^https?:\/\//.test(base) ? '/' : base,
      }
    },
    // Worked out once per root (#887: a docs build asked 1,428 times, ~13 s), again in dev once a file is added or
    // removed (configureServer, and build-app.ts's watch rebuilds). The names are also written to .clarusjs/components.json, for the editor.
    // ponytail: a library installed while the dev server runs needs a restart.
    // Keyed by the real path: callers spell the root differently (Windows: slashes, a short name).
    names: (root) => {
      const key = normalizePath(real(root))
      if (!names.has(key)) names.set(key, componentNames(root, options.components))
      return names.get(key)
    },
    forget: () => (names.clear(), walks.clear(), forgetReal()),
    // From src/ and the page folders outside it (#1620): their pages, and what they import, need client entries too.
    components: (appRoot, onRead, onDependency) => reachableComponents(appRoot, [...files.find(resolve(appRoot, 'src')), ...pageFolders.filter((p) => !`${p.dir}/`.startsWith('src/')).flatMap((p) => files.find(resolve(appRoot, p.dir))), ...extra(appRoot).filter((f) => existsSync(f))], (file) => { onRead?.(file); return files.read(file, appRoot, onDependency) }, extensions, aliases, files.names(appRoot)),
    read: (file, appRoot, onDependency) => {
      const code = readFileSync(file, 'utf8')
      const src = sources.find((x) => file.endsWith(x.extension))
      if (!src) return code
      // Real paths on both sides: the app root may be a symlink or a Windows short name while the file is resolved
      const rel = fromRoot(real(appRoot), real(file))
      return convert(src, code, file, { route: inPages(rel) ? routeFromFile(`/${rel}`, folders) : '', root: appRoot, addDependency: (dep) => onDependency?.(dep) })
    },
  }
  let fileRe = new RegExp(`\\.(${extensions.map((e) => e.slice(1)).join('|')})(\\?|$)`)
  // A component's stylesheet in dev (#728): note.tscl.css
  let styleRe = new RegExp(`\\.(${extensions.map((e) => e.slice(1)).join('|')})\\.css(\\?|$)`)
  // Each component's source when it was last compiled, to tell an edit that only changed its styles (#728)
  const edits = styleEdits()
  // The adapter option, removed after its deprecation (0.34 to 0.43): migrate-config.ts rewrites it.
  const removed = (options as { adapter?: unknown }).adapter
  if (removed !== undefined) {
    const name = String(removed)
    throw new Error(['netlify', 'vercel', 'cloudflare'].includes(name)
      ? `clarusjs: the adapter option was removed: import ${name} from '@clarusjs/deploy/${name}' and add ${name}() to plugins (clarusjs migrate --write does it)`
      : 'clarusjs: the adapter option was removed: add a deploy adapter from @clarusjs/deploy to plugins, such as netlify()')
  }
  // What the plugins' setup registered (an adapter), filled in the config hook.
  const pluginState: PluginState = {}
  let plugins: Promise<void> | undefined
  let root = process.cwd()
  let command: 'build' | 'serve' = 'serve'
  let outDir = 'dist' // the user's build.outDir: client/ and server/ go under it (#2079)
  let base = '/'
  // Vite's public folder, once resolved: site.image's size is read there (#852·4)
  let publicDir: string | false = false
  let envWarning: string | undefined
  let contracts: Promise<[string, EnvContract<any, any>][]> | undefined
  // `vite build` only: client entry name (see entryName) → public URL of its hashed chunk.
  // Read from the client manifest on disk, because Vite resolves config (and so creates a new plugin instance) per
  // environment: the server build cannot see state set during the client build.
  let built: Map<string, string> | undefined
  const builtUrls = (): Map<string, string> | undefined => {
    if (command !== 'build') return undefined
    if (built) return built
    const manifestFile = resolve(root, clientOut(outDir), '.vite/manifest.json')
    if (!existsSync(manifestFile)) {
      throw new Error(`clarusjs: client manifest not found at ${manifestFile}; the server build must run after the client build`)
    }
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as Record<string, { file: string; name?: string; isEntry?: boolean; css?: string[]; imports?: string[] }>
    built = new Map()
    // The CSS a chunk and the chunks it imports bring (a layout's script import, #905): a client page's render module
    // is loaded with a plain import(), which links none of it, so its shell does.
    const cssOf = (key: string, seen = new Set<string>()): string[] => {
      if (seen.has(key)) return []
      seen.add(key)
      return [...(manifest[key]?.css ?? []), ...(manifest[key]?.imports ?? []).flatMap((k) => cssOf(k, seen))]
    }
    // By entry name, and by source key: names are sanitized ([id] → _id_), keys keep the real path.
    for (const [key, chunk] of Object.entries(manifest)) {
      if (!chunk.isEntry) continue
      if (chunk.name) built.set(chunk.name, base + chunk.file)
      built.set(key, base + chunk.file)
      // And by the source's real path: Vite keys modules by their real path, which differs from the path the plugin
      // has when the project is reached through a symlink or a Windows short name (C:\\Users\\RUNNER~1).
      const [file, query] = key.split('?')
      built.set(real(resolve(root, file!)) + (query ? `?${query}` : ''), base + chunk.file)
      const sheets = query === 'render' ? [...new Set(cssOf(key))] : []
      // its CSS by both keys too, as server-entry.ts looks the chunk up
      if (sheets.length) for (const k of [key, real(resolve(root, file!)) + `?${query}`]) built.set(`${k}#css`, sheets.map((f) => base + f).join('\n'))
    }
    // What each entry chunk imports, and those theirs (#906): a fragment lists them for the islands it holds
    const importsOf = (key: string, into: string[] = []): string[] => {
      for (const k of manifest[key]?.imports ?? []) if (manifest[k] && !into.includes(base + manifest[k].file)) into.push(base + manifest[k].file), importsOf(k, into)
      return into
    }
    for (const [key, chunk] of Object.entries(manifest)) {
      const deps = chunk.isEntry ? importsOf(key).filter((u) => u !== base + chunk.file) : []
      if (deps.length) built.set(`${base + chunk.file}#imports`, deps.join('\n'))
    }
    return built
  }
  // The entries option (#2153): each name's input, the views and then its file. A name is a file name in dist/server.
  const ownEntries = (): Record<string, string> => {
    const clash = entryCaseProblem(Object.keys(options.entries ?? {}))
    if (clash) throw new Error(`clarusjs: ${clash}`)
    return Object.fromEntries(Object.entries(options.entries ?? {}).map(([name, file]) => {
      const bad = entryNameProblem(name)
      if (bad) throw new Error(`clarusjs: ${bad}`)
      if (typeof file !== 'string' || !file) throw new Error(`clarusjs: entries: ${name} needs its file, a path from the project root (src/jobs/worker.ts)`)
      return [name, OWN_ENTRY + name]
    }))
  }
  // An entries program's env check (#2153): the env contracts (the app's, each plugin's), checked before it runs, as the
  // page server checks them when it starts. '' when there are none.
  const entryEnvCheck = (): string => {
    const envs = [...(envModule ? [{ owner: 'app', module: real(resolve(root, envModule)) }] : []), ...(pluginState.envs ?? [])]
    if (!envs.length) return ''
    return envs.map((e, i) => `import * as __cl_env${i} from ${JSON.stringify(e.module.replace(/\\/g, '/'))}\n`).join('') +
      `import { contractOf as __cl_contractOf, envTable as __cl_envTable, parseEnv as __cl_parseEnv } from ${JSON.stringify(here('../env'))}\n` +
      `const __cl_table = __cl_envTable([${envs.map((e, i) => `[${JSON.stringify(e.owner)}, __cl_contractOf(${JSON.stringify(e.owner)}, ${JSON.stringify(e.module)}, __cl_env${i})]`).join(', ')}])\n` +
      `__cl_parseEnv(__cl_table.server, __cl_table.owners.server, globalThis.process?.env ?? {})\n`
  }
  let devServer: ViteDevServer | undefined
  // endpoints(): the endpoint manifest while the dev server runs, for devtools (#1595).
  const endpoints = () => (devServer ? devManifest(devServer, folders) : Promise.reject(new Error('clarusjs: endpoints() needs the dev server')))
  // For devtools (#1650): routes, matching and component files while the dev server runs.
  // The plugins as devtools shows them: keys and env states, never values.
  const pluginsReport = async () => devServer ? pluginReport(pluginState, devServer, await (contracts ?? Promise.resolve([])).catch(() => [])) : Promise.reject(new Error('clarusjs: plugins() needs the dev server'))
  const devtools = devtoolsApi({ endpoints, plugins: pluginsReport, panels: () => pluginState.panels ?? [],
    root: () => devServer?.config.root ?? root, files, modes: () => options.routes ?? {}, aliases: () => aliases, server: () => devServer,
    checkOptions: () => ({ sources, engineExtensions: options.engines?.map((e) => e.extension), viteAliases: devServer?.config.resolve.alias, lint: options.lint, lintRules: options.lintRules, components: options.components, envPrefix: devServer?.config.envPrefix, routes: options.routes, folders, layouts: options.layouts }),
  })
  return {
    name: 'clarusjs',
    // For clarusjs check (src/cli/project.ts): the page sources it should type-check too.
    api: { sources, get engines() { return options.engines }, get lint() { return options.lint }, get lintRules() { return options.lintRules }, get components() { return options.components }, get env() { return options.env }, envModule, app, get routes() { return options.routes }, get layouts() { return options.layouts }, folders, endpoints, devtools },
    async config(userConfig, env) {
      if (env.command === 'build' && !env.isPreview) said = buildSaid ??= said
      // Vite makes its logger from customLogger after the config hooks: ours leaves out the minifier's warnings about
      // standard selectors it doesn't know yet (styles.ts), and delegates to the app's logger without changing it.
      userConfig.customLogger = quietLogger(userConfig.customLogger ?? createLogger(userConfig.logLevel, { allowClearScreen: userConfig.clearScreen }))
      // Plugins first (a `clarusjs` key on any Vite plugin): what they register shapes the rest. Once per instance:
      // Vite resolves the config again for each environment.
      plugins ??= (async () => {
        const ctx = { root: resolve(userConfig.root ?? process.cwd()), command: env.command, mode: env.mode }
        await setupPlugins(userConfig.plugins, ctx, pluginState, userConfig, env)
        if (!env.isPreview) writePluginTypes(ctx.root, pluginState.provides)
        // Plugins' options under the app's (ctx.extend), checked as the app's are; then the config hooks read them.
        if (pluginState.extensions?.length) {
          Object.assign(options, mergeOptions(app, pluginState.extensions))
          Object.assign(modes, options.routes)
          sources.splice(0, sources.length, ...(options.sources ?? []))
          extensions.splice(1, extensions.length, ...sources.map((src) => src.extension))
          const kinds = extensions.map((e) => e.slice(1)).join('|')
          fileRe = new RegExp(`\\.(${kinds})(\\?|$)`)
          styleRe = new RegExp(`\\.(${kinds})\\.css(\\?|$)`)
          checkOptions()
        }
        const frozen = frozenCopy(options)
        for (const hook of pluginState.config ?? []) await hook.run(frozen)
      })()
      await plugins
      building = env.command === 'build' && !env.isPreview
      // Before configResolved, for the compiles the config hook makes (the islands, styles.css): with the transform's
      // options they share its lowering (#1745). configResolved sets Vite's resolved base; a base Vite rewrites (no
      // trailing slash) only costs a second lowering.
      command = env.command
      base = userConfig.base ?? base
      preview = !!env.isPreview
      extra = (appRoot) => pluginsOf(userConfig.plugins).flatMap((p) => (p.api as { clarusComponents?: (root: string) => string[] } | undefined)?.clarusComponents?.(appRoot) ?? [])
      // The plugin's own component and stylesheet discovery resolves the same aliases Vite does.
      const projectRoot = resolve(userConfig.root ?? process.cwd())
      outDir = userConfig.build?.outDir ?? 'dist'
      aliases = projectAliases(projectRoot, userConfig.resolve?.alias)
      // For Vite: ~/ and the tsconfig/jsconfig paths (its own resolve.alias it already has). Not Vite's
      // resolve.tsconfigPaths: that only applies to files the tsconfig includes, and .tscl files never are. Regexes:
      // a string find only matches itself, or itself followed by '/'.
      const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      // The built-in ~/ only when the project maps ~ nowhere, its Vite config included (#2096).
      const own = projectAliases(projectRoot).filter((a) => !a.builtin || aliases.some((x) => x.builtin)).map((a) => ({ find: new RegExp(`^${escape(a.find)}${a.exact ? '$' : a.find.endsWith('/') ? '' : '(?=/|$)'}`), replacement: a.replacement }))
      const config: UserConfig = {
        appType: 'custom',
        resolve: {
          alias: [
            { find: 'clarusjs/runtime/server', replacement: here('../runtime/server') },
            { find: 'clarusjs/runtime', replacement: here('../runtime/index') },
            { find: 'clarusjs/motion', replacement: here('../runtime/motion') },
            // One copy, served by Vite (never pre-bundled): its browser values read import.meta.env.
            { find: /^clarusjs\/env$/, replacement: here('../env') },
            ...own,
          ],
        },
      }
      if (env.isPreview) config.build = { outDir: clientOut(outDir) } // preview serves the static site
      // .env files for server code (process.env), in dev, build and preview; then the env option's required variables.
      // envDir: false loads no file; the required variables are still checked, against the environment.
      releaseServerEnv()
      const envFiles = userConfig.envDir === false ? {} : loadEnv(env.mode, resolve(projectRoot, userConfig.envDir ?? '.'), '')
      const prefixes = [userConfig.envPrefix ?? 'VITE_'].flat()
      // Browser variables come from the environment too (Vite reads VITE_ ones there), not only the files.
      const browserVars = { ...Object.fromEntries(Object.entries(process.env).filter(([k, v]) => v !== undefined && prefixes.some((p) => k.startsWith(p))) as [string, string][]), ...envFiles }
      // The env contracts (the app's, then each plugin's), loaded once, checked against this environment.
      // A module that fails to load (a syntax error) is reported as a problem (dev warns) and loaded again next time.
      contracts ??= loadContracts([...(envModule ? [{ owner: 'app', module: real(resolve(projectRoot, envModule)) }] : []), ...(pluginState.envs ?? [])], projectRoot, contractAliases(projectRoot, userConfig.resolve?.alias))
        .catch((e) => { contracts = undefined; throw e })
      // The .env files' server variables reach process.env first, so the contracts see them; the browser side sees
      // only what Vite sends the browser (its prefixes).
      const required = loadServerEnv(browserVars, prefixes, options.env as EnvOption | undefined)
      const sent = Object.fromEntries(Object.entries(browserVars).filter(([k]) => prefixes.some((p) => k.startsWith(p))))
      const loading = contracts // the promise (a failed load clears contracts, to load again next time)
      const contractProblem = await loading.then((c) => checkContracts(c, process.env, sent), (e: Error) => `clarusjs: env: ${e.message}`)
      const missing = [required, contractProblem].filter(Boolean).join('\n') || undefined
      // Written first, and with no env option too (#2125): the types match the config even when the build fails below
      if (!env.isPreview) writeEnvTypes(projectRoot, options.env as EnvOption | string | undefined, envDeclared(await loading.catch(() => [])))
      if (missing && env.command === 'build' && !env.isPreview) throw new Error(missing)
      envWarning = missing && !env.isPreview ? missing : undefined
      // Packages that ship components are bundled for server rendering: Node can't load a .tscl file itself.
      const shipping = new Set<string>()
      // What a long first read is doing (a large Markdown site: minutes, before Vite prints anything). The config is
      // resolved again for each environment; those runs read from the caches, in no time, and say nothing.
      const say: ProgressOptions = { logger: createLogger(userConfig.logLevel, { customLogger: userConfig.customLogger, allowClearScreen: false }), ...(userConfig.logLevel && userConfig.logLevel !== 'info' ? { tty: false } : {}) }
      const started = performance.now()
      const key = JSON.stringify([projectRoot, modes, options.layouts, options.components, options.fragments, sources.map((x) => [x.extension, x.toTscl]), extra(projectRoot), aliases], (_, v: unknown) => typeof v === 'function' ? String(v) : v)
      const srcList = () => files.find(resolve(projectRoot, 'src')).join('\n')
      const memo = building && buildInputs?.key === key && buildInputs.src === srcList() && [...buildInputs.read].every(([f, t]) => mtime(f) === t) ? buildInputs : undefined
      const read = new Map<string, number>()
      let listed = memo?.listed ?? []
      // The dev server needs only the packages that ship components: from the dependencies, without reading (and
      // converting) every page before it starts (#889). A build reads them all, for its islands and stylesheet.
      const serving = env.command === 'serve' && !env.isPreview
      const shipped = serving ? shippingPackages(projectRoot) : undefined
      if (!env.isPreview && !memo && !shipped) {
        const reading = progress('reading components', 0, say)
        // Files a page source included are read too: an edit to one can make its page an island (or not).
        listed = files.components(projectRoot, (file) => { read.set(file, mtime(file)); reading.tick(relative(projectRoot, file).split(sep).join('/')) }, (dep) => read.set(dep, mtime(dep)))
        reading.done(`${listed.length} files`)
      }
      if (!env.isPreview) {
        const parts = shipped ?? listed.flatMap((file) => { const name = packageOfFile(file); return name ? [[name, file] as const] : [] })
        for (const [name] of parts) shipping.add(name)
        // and @clarusjs ones: some ship .ts sources, which Node won't strip under node_modules (#1163)
        config.ssr = { noExternal: [...shipping, /^@clarusjs\//] }
        // Vite's scan skips .tscl under node_modules: their imports would load raw, a second copy (#1166)
        if (env.command === 'serve') {
          const include = packageImports(parts)
          if (include.length) config.optimizeDeps = { include }
        }
        // Vercel and Cloudflare run the server with nothing installed: every dependency goes in the bundle.
        if (pluginState.adapter?.ssrNoExternal) config.ssr = { noExternal: true }
      }
      if (env.command !== 'build') return config
      if (userConfig.base !== undefined && !userConfig.base.startsWith('/') && !/^https?:\/\//.test(userConfig.base)) {
        // Pages live at different depths and islands are imported from the loader, so URLs must not be relative.
        throw new Error(`clarusjs: relative base "${userConfig.base}" is not supported; use an absolute base such as "/" or "/docs/"`)
      }
      // Client entries: the island loader plus every stateful component. Stateless components never reach the client.
      const appRoot = resolve(userConfig.root ?? process.cwd())
      // No prototype: a component named constructor or __proto__ is an entry like any other.
      const input: Record<string, string> = Object.assign(Object.create(null), memo?.input)
      // One file per name: two that would share one (a dot folder and its _ twin, two versions of a package) stop the
      // build, instead of one island quietly loading the other's code.
      const add = (name: string, file: string) => {
        const taken = input[name]
        if (taken !== undefined && taken !== file) {
          const show = (f: string) => relative(appRoot, f.replace(/\?render$/, '')).split(sep).join('/')
          throw new Error(`clarusjs: ${show(taken)} and ${show(file)} would be built under the same name "${name}" (a folder starting with a dot is named with _, a package's files after the package): rename one, or use one version of the package`)
        }
        input[name] = file
      }
      if (!memo) {
        // clarusjs's own entries first, through add() too: a component named like one (cl-router.tscl) is an error.
        add(LOADER_ENTRY, here('../runtime/loader'))
        const client = clientPages(appRoot, modes, files)
        if (client.size) add(ROUTER_ENTRY, '/cl-router.js')
        if (options.fragments) add(NAV_ENTRY, here('../runtime/fragments'))
        const graph = pageGraph(appRoot, files, aliases)
        // Each page's component stylesheet (#824 P1): one entry per set of components pages use.
        for (const [name, file] of writeStyles(appRoot, files, styleGroups(appRoot, files, graph, client.keys()).sheets)) add(name, file)
        const components = files.components(appRoot)
        const finding = progress('finding islands', components.length, say)
        let islands = 0
        for (const file of components) {
          let stateful: boolean
          try { stateful = isStateful(file, files.read(file, appRoot), files.compileOptions(file, appRoot)) } catch (err) {
            // A compile error found here, before the transforms (#2076): with its code and page, as the transform says it
            if (err instanceof ClarusError) err.message = coded(err)
            throw err
          }
          if (stateful) { add(entryName(appRoot, file), file); islands++ }
          finding.tick(relative(appRoot, file).split(sep).join('/'))
        }
        finding.done(`${islands} of ${components.length} components`)
        // Client routes: each page's render function for the browser (the router was added above).
        // Stylesheets imported by pages and components: each goes through Vite's CSS pipeline as its own entry. Those
        // only views import too (#2122 review): renderDocument() inlines them, and the files they link must be built.
        for (const sheet of new Set([...[...graph.values()].flatMap((p) => p.css), ...viewSheets(appRoot, files, aliases)])) {
          if (!existsSync(sheet)) {
            // #2097: at the @import that names it, as check reports it
            for (const file of new Set([...files.pages(appRoot), ...[...graph.values()].flatMap((p) => p.components)])) {
              let parsed
              try { parsed = parseFile(file, files.read(file, appRoot), files.names(appRoot)) } catch { continue }
              const imp = parsed.cssImports.find((c) => importedFile(appRoot, file, c.from, aliases) === sheet)
              if (!imp) continue
              const before = files.read(file, appRoot).slice(0, imp.start)
              throw new Error(`${relative(appRoot, file).split(sep).join('/')}:${before.split('\n').length}:${imp.start - before.lastIndexOf('\n')} ${unresolvedMessage(imp.from)}`)
            }
            throw new Error(`clarusjs: imported stylesheet not found: ${relative(appRoot, sheet)}`)
          }
          add(`css/${sourceName(appRoot, sheet).replace(/\.css$/, '')}`, sheet)
        }
        for (const file of client.values()) add(renderEntry(entryName(appRoot, file)), `${file}?render`)
        // #1263: the fills of islands' row templates, each its own module for the rows the browser adds
        for (const [file, index] of rowFills(appRoot, files, aliases)) add(fillEntry(entryName(appRoot, file), index), `${file}?fill=${index}`)
        readMs ||= performance.now() - started // the first run: the one that read everything
        buildInputs = { key, src: srcList(), read, listed, input: { ...input } }
      }
      config.builder = {}
      config.environments = {
        // Island chunks are loaded with import() and must keep their `attach` export.
        client: { build: { outDir: clientOut(outDir), manifest: true, rolldownOptions: { input, preserveEntrySignatures: 'exports-only' } } },
        // Always .mjs, so Node loads it as ESM whatever the app's package.json says.
        // The entries option's programs (#2153) beside it, sharing its chunks: dist/server/<name>.mjs.
        ssr: { build: { outDir: serverOut(outDir), rolldownOptions: { input: { index: ENTRY, ...ownEntries() }, output: { entryFileNames: '[name].mjs' } } } },
      }
      return config
    },
    // Each build re-reads the client manifest: a builder can run buildApp() more than once.
    buildStart() { built = undefined },
    // Client build: nested islands rendered in the browser get their chunk's real URL.
    generateBundle(_options, bundle) {
      if (this.environment.config.consumer !== 'client' || command !== 'build') return
      const byName = new Map<string, string>()
      // By sanitized name and by the raw entry name from the source path ([id] stays [id]).
      for (const out of Object.values(bundle)) {
        if (out.type !== 'chunk' || !out.isEntry) continue
        byName.set(out.name, base + out.fileName)
        // Only island chunks: a client page's ?render chunk would otherwise take its island's place.
        if (out.facadeModuleId && !/[?&]render\b/.test(out.facadeModuleId)) byName.set(entryName(root, out.facadeModuleId.replace(/\?.*$/, '')), base + out.fileName)
      }
      for (const out of Object.values(bundle)) {
        if (out.type !== 'chunk' || !out.code.includes(CHUNK_TOKEN)) continue
        out.code = out.code.replace(/__CLARUS_CHUNK__\[(.+?)\]__/g, (_, name: string) => {
          const url = byName.get(name)
          if (!url) this.error(`clarusjs: no client chunk for ${name}.tscl (stateful components must be under src/)`)
          return url!
        })
      }
    },
    configResolved(config) {
      if (envWarning) config.logger.warn(envWarning)
      root = config.root
      command = config.command
      base = config.base
      publicDir = config.publicDir
      // The runtime pages load in dev (/cl-loader.js and its imports) is served from clarusjs's own folder, outside the
      // app when clarusjs is linked (#889). Appended to the resolved list (read on every request), normalised as Vite
      // normalises its own entries: Vite's default or the project's list stays exactly as Vite resolved it (from the
      // real root, not a symlink or a Windows short name like RUNNER~1).
      const runtimeDir = normalizePath(dirname(here('../runtime/loader')))
      if (command === 'serve' && !preview && !config.server.fs.allow.includes(runtimeDir)) config.server.fs.allow.push(runtimeDir)
      // Component files the automatic imports can't name (#458), said once.
      if (options.components?.auto !== false) {
        const found = files.find(resolve(root, 'src')).filter((f) => f.endsWith('.tscl')).map((f) => relative(root, f).split(sep).join('/'))
        for (const file of componentIndex(found, options.components?.dirs ?? COMPONENT_DIRS).skipped) {
          config.logger.warn(`clarusjs: ${file} isn't imported automatically: its name isn't kebab-case (rename it, or @import it)`)
        }
      }
      // The names, libraries' too, once now: a library that isn't installed fails here, and the editor gets
      // .clarusjs/components.json as soon as the dev server or a build starts.
      files.names(root)
      // What's likely wrong with the layouts option (#847), each said once.
      if (options.layouts?.length) for (const w of layoutWarnings(root, files, options.layouts)) {
        if (said.has(w)) continue
        said.add(w)
        config.logger.warn(w)
      }
      const pageList = files.pages(root).map((f) => relative(root, f).split(sep).join('/'))
      // #1724: a name mixing a [param] with other text is one literal segment; said once per file.
      for (const w of [...segmentWarnings([...pageList, ...routeEndpointFiles(root, files.folders)], files.folders)]) {
        const text = `clarusjs: ${w.file}: ${w.message}`
        if (!said.has(text)) { said.add(text); config.logger.warn(text) }
      }
      // #1819: an option or export that has no effect where it's written. An export nothing reads fails the build (every
      // request under a guard without guard answers 500); in dev it's said, once, and the page shows the failure.
      const configFile = config.configFile ? relative(root, config.configFile).split(sep).join('/') : 'vite.config.ts'
      const noEffect = [
        ...componentDirWarnings(configFile, options.components?.dirs),
        ...(options.engines?.length ? engineWarnings(root, configFile, options.engines.map((e) => e.extension), files.folders.filter((f) => !f.api).map((f) => f.dir)) : []),
        ...entryProblems(root, configFile, options.entries, files.folders.map((f) => f.dir)),
        ...optionWarnings({ file: configFile, routes: options.routes, headers: options.headers, routeList: appRoutes(files.pages(root).map((f) => relative(root, f).split(sep).join('/')), routeEndpointFiles(root, files.folders), files.folders), publicFiles: config.publicDir ? publicPaths(config.publicDir) : [], assetsDir: config.build?.assetsDir, siteUrl: options.site?.url }),
        ...exportProblems(root, files.folders),
        ...folderLayoutWarnings(root, files.folders, options.layouts ?? [], extensions),
        ...sharedPathWarnings(pageList, routeEndpointFiles(root, files.folders), files.folders),
      ]
      const errors = noEffect.filter((p) => p.severity === 'error').map((p) => `clarusjs: ${p.file}: ${p.message}`)
      if (errors.length && command === 'build' && !preview) throw new Error(errors.join('\n'))
      for (const p of noEffect) {
        const w = `clarusjs: ${p.file}: ${p.message}`
        if (said.has(w)) continue
        said.add(w)
        if (p.severity === 'error') config.logger.error(w)
        else config.logger.warn(w)
      }
      // #1642: an island page that renders the document (<html>) never attaches; said once per page.
      const names = files.names(root)
      for (const page of files.pages(root)) {
        // A client route renders whole in the browser (the router), not as an island the server wraps
        if (!page.endsWith('.tscl') || !isPageFile(page.split(sep).join('/')) || modeFor(routeFromFile(`/${relative(root, page).split(sep).join('/')}`, files.folders), options.routes ?? {}) === 'client') continue
        const text = files.read(page, root)
        let island = false
        try { island = isIsland(parseFile(page, text, names), page, text) } catch {} // errors: on compile
        const found = island ? documentIn(root, page, (f) => files.read(f, root), aliases, names) : undefined
        if (!found) continue
        const lines = text.slice(0, found.start).split('\n')
        const w = `clarusjs: ${relative(root, page).split(sep).join('/')}:${lines.length}:${lines.at(-1)!.length + 1} ${documentIslandMessage(found.via, root)}`
        if (said.has(w)) continue
        said.add(w)
        config.logger.warn(w)
      }
    },
    // Order matters: the server build needs the client's hashed URLs, and prerendering needs the server build (build-app.ts).
    async buildApp(builder) {
      try {
        await buildApp(builder, options, files, readMs, aliases, pluginState)
      } finally {
        buildConversions = buildInputs = buildSaid = undefined
        // A builder can run buildApp() again: the next build lists folders, names and real paths afresh (a component
        // added, a symlink moved). Not before this one: the config hooks filled them for it.
        files.forget!()
      }
    },
    // order 'pre': before Vite resolves the relative import itself.
    resolveId: { order: 'pre', handler(id, importer) {
      // Server-only modules never reach the browser (a type-only import is gone before this).
      const bare = this.environment?.config.consumer === 'client' ? serverOnly(id, root) : undefined
      if (bare && bare === id) this.error(serverOnlyMessage(bare, importer && relative(root, importer)))
      // The navigation guard is shared in the source, but a page loads either the router or the fragment navigator,
      // never both: each gets its own copy, as a shared chunk would cost every page a request and ~200 bytes.
      if (/^\.\/navigate\.[jt]s$/.test(id) && importer && /[\\/]runtime[\\/](router|fragments)\.[jt]s$/.test(importer)) {
        return `${here('../runtime/navigate')}?cl-copy=${/router\.[jt]s$/.test(importer) ? 'router' : 'nav'}`
      }
      // A ?render module is a component's server form, run in the browser when an island renders it (#833): there
      // `browser` is false, as on the server, so its browser-only code (a listener on window, a timer) runs once, in the
      // island's own module, not again each time its parent re-renders it. The rest of the runtime is the page's own.
      // ponytail: only the component's own import; a module of the app it imports reads the real `browser`.
      if (id === 'clarusjs/runtime' && importer && /[?&]render\b/.test(importer) && this.environment?.config.consumer === 'client') {
        return this.resolve(id, importer, { skipSelf: true }).then((real) => real && RENDER_RUNTIME + real.id) // async only here
      }
      // A <link rel="preload">'s relative href (#1023, see preloadAssets in compiler/ir.ts): the file beside the
      // component, as its built URL; with none, the href as written (relative to the page, as before).
      if (id.endsWith(PRELOAD) && importer) {
        const href = id.slice(0, -PRELOAD.length)
        const file = resolve(dirname(importer.replace(/\?.*$/, '')), href)
        return existsSync(file) ? `${file}?url` : `\0${PRELOAD}${href}`
      }
      if (id === '/cl-loader.js') return here('../runtime/loader')
      if (id === '/cl-router.js') return '\0cl-router'
      if (id === '/cl-nav.js') return here('../runtime/fragments')
      if (id === '/cl-hot.js') return here('../runtime/hot')
      if (id === '/cl-dev.js') return here('../runtime/dev') // dev only: the dev server's middleware writes its script tag
      if (id === ENTRY) return '\0' + ENTRY
      if (id === VIEWS_ENTRY || id === `${VIEWS_ENTRY}?env` || id.startsWith(OWN_ENTRY)) return '\0' + id
      // A component's stylesheet (#728): the component's own path plus .css, as an absolute id (no such file exists)
      // Its query stays: a <link>'s request is ?direct, which makes Vite serve CSS rather than a JS module.
      if (styleRe.test(id)) {
        const path = id.replace(/\?.*$/, '')
        const query = id.slice(path.length)
        const file = path.slice(0, -STYLE_SUFFIX.length)
        if (existsSync(file)) return id
        if (path.startsWith('/@fs/')) return path.slice(4) + query
        if (existsSync(resolve(root, `.${file}`))) return resolve(root, `.${path}`) + query
      }
      // #2087: a linked package's page is the app's: a package it imports not found from there is found from the root.
      if (importer && /^[^./\0]/.test(id) && !/^[a-z]+:/i.test(id) && linkedPage(importer.replace(/\?.*$/, ''))) {
        return this.resolve(id, importer, { skipSelf: true }).then((found) => found ?? this.resolve(id, resolve(root, 'index.html'), { skipSelf: true }))
      }
    } },
    // order 'pre': a page source's file is read as text before Vite's asset loader can claim it (.txt,
    // assetsInclude), so the transform converts the original text, never a URL module.
    load: { order: 'pre', handler(id) {
      const server = this.environment?.config.consumer === 'client' ? serverOnly(id, root) : undefined
      if (server) {
        const importer = this.getModuleInfo?.(id)?.importers?.[0]
        this.error(serverOnlyMessage(server, importer && relative(root, importer)))
      }
      // The browser app (runtime/app.ts): in the browser, filled with the plugins' browser makers (none: as it is, 0 B);
      // on the server, a read is an error naming it a browser value.
      if (id.replace(/\?.*$/, '').replace(/\\/g, '/') === APP) {
        const code = readFileSync(here('../runtime/app'), 'utf8')
        if (this.environment?.config.consumer !== 'client') {
          return code + `\nObject.setPrototypeOf(app, new Proxy({}, { get(t, k, r) { if (typeof k === 'string' && k !== 'then' && k !== 'toJSON' && !(k in Object.prototype)) throw new Error(\`clarusjs: app.\${k} is a browser value: read it in an event handler or under if (browser), or load the data and pass it as a prop\`); return Reflect.get(t, k, r) } }))\n`
        }
        const browser = (pluginState.provides ?? []).filter((p) => p.point === 'browser')
        if (!browser.length) return null
        return browser.map((p, i) => `import __cl_browser${i} from ${JSON.stringify(p.module.replace(/\\/g, '/'))}\n`).join('') + code +
          `\nfillApp(app, [${browser.map((p, i) => `[${JSON.stringify(p.owner)}, __cl_browser${i}]`).join(', ')}], import.meta.env)\n`
      }
      // A component's stylesheet in dev (#728): its compiled CSS; Vite's CSS pipeline takes it from here.
      if (styleRe.test(id)) {
        const file = id.replace(/\?.*$/, '').slice(0, -STYLE_SUFFIX.length)
        // Read only what the dev server may serve (server.fs.allow): an /@fs/ URL can name any path on disk.
        if (this.environment.mode === 'dev' && !isFileLoadingAllowed(this.environment.config, file)) this.error(`clarusjs: ${file} is outside server.fs.allow`)
        this.addWatchFile(file)
        return componentCss(root, files, file)
      }
      // renderDocument()'s CSS for a view (#2120 P2): its imported sheets, then its and its components' <style>s in the
      // build's order (as a page links them), each as Vite's processed text. Only loaded when the view is rendered as a
      // document, so no view's graph is walked before.
      if (/[?&]view-css\b/.test(id)) {
        const file = id.replace(/\?.*$/, '')
        const { css, components } = viewGraph(root, files, file, aliases)
        for (const c of components) this.addWatchFile(c)
        const styled = components.filter((c) => { try { return componentCss(root, files, c) !== '' } catch { return false } }).sort(styleOrder(root, files))
        const ids = [...css.map((sheet) => `${sheet}?inline`), ...styled.map((c) => `${c}${STYLE_SUFFIX}?inline`)].map((x) => normalizePath(x))
        return ids.map((x, i) => `import __cl_css${i} from ${JSON.stringify(x)}\n`).join('') + `export default [${ids.map((_, i) => `__cl_css${i}`).join(', ')}]\n`
      }
      // The script of a child a parent renders in the browser runs there on each render (#1484): its effects and
      // cleanups are the child island's, run by its attach, so here effect() runs nothing and onDispose() keeps nothing.
      if (id.startsWith(RENDER_RUNTIME)) return `export * from ${JSON.stringify(id.slice(RENDER_RUNTIME.length))}\nexport const browser = false\nexport const effect = () => () => {}\nexport const onDispose = () => {}\n`
      if (id.startsWith(`\0${PRELOAD}`)) return `export default ${JSON.stringify(id.slice(PRELOAD.length + 1))}\n`
      // The router's entry: router.ts, whose exports (for tests) the built chunk then leaves out.
      if (id === '\0cl-router') return `import ${JSON.stringify(here('../runtime/router'))}`
      if (id === '\0' + VIEWS_ENTRY) return viewsEntry({ root, files, extensions, options, base })
      if (id === `\0${VIEWS_ENTRY}?env`) return entryEnvCheck()
      // An entries option's program (#2153): the views registered first (imports run in order), then the file, with
      // its exports (a default one only if it has one: export * leaves it out).
      if (id.startsWith('\0' + OWN_ENTRY)) {
        const name = id.slice(OWN_ENTRY.length + 1)
        const file = normalizePath(resolve(root, options.entries![name]!))
        const bad = entryFileProblem(root, name, options.entries![name])
        if (bad) this.error(`clarusjs: ${bad}`)
        const defaulted = exportsDefault(readFileSync(file, 'utf8'))
        // A module's own code runs after all its imports: the check, in a module of its own, runs before the program's.
        return `import ${JSON.stringify(VIEWS_ENTRY)}\n` + (entryEnvCheck() ? `import ${JSON.stringify(`${VIEWS_ENTRY}?env`)}\n` : '') +
          `export * from ${JSON.stringify(file)}\n` + (defaulted ? `export { default } from ${JSON.stringify(file)}\n` : '')
      }
      if (id !== '\0' + ENTRY) {
        if (/[?&](raw|url|inline)\b/.test(id) || id.startsWith('\0')) return null
        const file = id.replace(/\?.*$/, '')
        if (!sources.some((x) => file.endsWith(x.extension)) || !inPages(fromRoot(root, file))) return null
        return readFileSync(file, 'utf8')
      }
      return serverEntry({ root, files, aliases, modes, extensions, options, base, command, publicDir, urls: builtUrls(), provides: pluginState.provides, envs: [...(envModule ? [{ owner: 'app', module: real(resolve(root, envModule)) }] : []), ...(pluginState.envs ?? [])] })
    } },
    transform: {
      filter: { get id() { return fileRe } }, // read once the plugins' page sources are merged
      async handler(raw, id) {
        // Imported as text, a URL or inline (component.tscl?raw for a code sample): Vite's, never compiled. ?view-css is
        // the view's CSS list (load, above).
        if (/[?&](raw|url|inline|view-css)\b/.test(id)) return null
        const file = id.replace(/\?.*$/, '')
        // The baseline is the file as on disk, as the next edit is read (hmr.ts): `raw` comes after `enforce: 'pre'`
        // plugins (highlightTemplates), which made every style-only edit look like a markup change (#889).
        edits.compiled(file, ((): string => { try { return readFileSync(file, 'utf8') } catch { return raw } })())
        // A page source's file is compiled from the .tscl text it produces: only under src/pages, and never when it is
        // imported as text or a URL (CHANGELOG.md?raw stays a string).
        const src = sources.find((x) => file.endsWith(x.extension))
        const rel = fromRoot(root, file)
        if (src && (/[?&](raw|url|inline)\b/.test(id) || !inPages(rel))) return null
        const code = src
          ? convert(src, raw, file, { route: inPages(rel) ? routeFromFile(`/${rel}`, folders) : '', root, addDependency: (dep) => this.addWatchFile(dep) })
          : raw
        // ?render: a component's server render function, used in the browser to render children of islands.
        const renderQuery = /[?&]render\b/.test(id)
        const target = this.environment.config.consumer === 'server' || renderQuery ? 'server' : 'client'
        // ponytail: ?import makes Vite's dev transform middleware serve .tscl as JS for the loader's dynamic import; build output uses hashed chunk URLs from the client manifest (stage 3)
        const consumer = this.environment.config.consumer
        // Server build: chunk URLs come from the client manifest. Client build (a ?render child): the chunk doesn't
        // exist yet, so write a placeholder that generateBundle swaps for the real file name. Dev: the source URL.
        const urls = consumer === 'server' ? builtUrls() : undefined
        // Built URLs by entry name, or by source key when the name was sanitized ([tag] → _tag_).
        const clientUrl = urls
          ? urls.get(entryName(root, file)) ?? urls.get(relative(root, file).split(sep).join('/')) ?? urls.get(real(file))
          : command === 'build' ? `${CHUNK_TOKEN}[${entryName(root, file)}]__` : base.replace(/\/$/, '') + clientUrlFor(root, file)
        if (urls && !clientUrl && isStateful(file, code, files.compileOptions(file, root))) {
          this.error(`${file}: stateful component is not under src/, so it has no client chunk`)
        }
        // Imports that aren't relative or root paths must resolve (an alias, a package): otherwise a located error at
        // the @import, naming it, rather than Vite's error about the compiled module.
        let parsed
        try { parsed = parseFile(file, code, files.names(root)) } catch { parsed = null } // compile reports it below
        for (const imp of parsed ? [...parsed.imports, ...parsed.dataImports, ...parsed.cssImports] : []) {
          if (/^[./]/.test(imp.from) || /^[a-z]+:/i.test(imp.from)) continue
          const spec = imp.from.replace(/\?.*$/, '')
          // this.resolve skips this plugin's own resolveId: a linked package's page tries the app too, as resolveId does (#2087)
          if (await this.resolve(spec, id) ?? (linkedPage(file) ? await this.resolve(spec, resolve(root, 'index.html')) : null)) continue
          const before = code.slice(0, imp.start)
          const line = before.split('\n').length
          this.error(`${rel}:${line}:${imp.start - before.lastIndexOf('\n')} ${unresolvedMessage(imp.from)}`)
        }
        try {
          // A ?render module runs in the browser: its child components must be render modules too.
          const renderImports = renderQuery && this.environment.config.consumer !== 'server'
          // moduleType: a source extension may have its own built-in type in Rolldown (.txt is text); the output is JS.
          // A component with a loader (#97) reads what it loaded, by its path from the root.
          // Both real paths: a root reached through a symlink (or a Windows short name) would make it ../../… otherwise
          const loader = componentLoaderOf(root, file, folders) ? relative(real(root), real(file)).split(sep).join('/') : undefined
          // Dev: an island's module swaps itself in place when its file changes (#53).
          const hot = command === 'serve' && target === 'client' ? '/cl-hot.js' : undefined
          // Lowered with the options the graph's client compile uses (#1745), the file named as they name it (#1742): one lowering.
          // #825 P6: the app's class merger, in what the server renders (a ?render module runs in the browser)
          const classMerge = !!options.classMerge && consumer === 'server' && !renderQuery
          // #1263: a fill's browser module (?fill=N), for an island's row template; and on the server, each fill's URL
          const fillQuery = /[?&]fill=(\d+)/.exec(id)
          const fillUrl = consumer === 'server' && !renderQuery
            ? (i: number) => (urls ? urls.get(fillEntry(entryName(root, file), i)) : `${base.replace(/\/$/, '')}${clientUrlFor(root, file).replace(/\?.*$/, '')}?fill=${i}&import`)
            : undefined
          // An imported icon map's module (#2135) is watched: an edited map compiles the component again
          const iconModule = iconModulesFor(file, () => aliases, (path) => { this.addWatchFile(path); const key = path.split(sep).join('/'); (iconReaders.get(key) ?? iconReaders.set(key, new Set()).get(key)!).add(file) })
          const out = fillQuery
            ? compile(code, { file, ...files.compileOptions(file, root), target: 'server', renderImports: true, fill: Number(fillQuery[1]), icon: iconsFor(file), iconModule })
            : compile(code, { file, ...files.compileOptions(file, root), target, clientUrl, renderImports, loader, hot, icon: iconsFor(file), iconModule, ...(classMerge ? { classMerge } : {}), ...(fillUrl ? { fillUrl } : {}) })
          // Every component compiles for the server once: warnings from there, so each is said once.
          if (consumer === 'server' && !renderQuery) for (const w of out.warnings) this.warn(coded(w))
          // Vite draws its own line on a terminal while it transforms: ours only in CI logs, and the phase's summary.
          if (command === 'build' && consumer === 'server' && !renderQuery && inPages(rel) && isPageFile(`/${rel}`)) {
            (compiling ??= progress('compiling pages', files.pages(root).length, { logger: this.environment.logger, live: false })).tick(rel)
          }
          // #884 P2: the script's lines map to the .tscl (stack traces, DevTools); the rest maps to nothing
          return { code: out.code, map: out.map ?? null, moduleType: 'js' }
        } catch (err) {
          // Its place, for Vite's frame, only in a .tscl: a page source's error is at a line of the converted text, and
          // Vite draws the frame from the file as written
          if (err instanceof ClarusError) this.error(coded(err), src ? undefined : { line: err.line, column: err.column - 1 })
          throw err
        }
      },
    },
    buildEnd() {
      if (this.environment.config.consumer !== 'server' || !compiling) return
      compiling.done()
      compiling = undefined
    },
    // The built site is static files, served as a host serves them (preview.ts).
    configurePreviewServer(server) {
      return configurePreview(server)
    },
    // What an edit sends the browser: just a component's stylesheet, an island's own update, or a full reload (hmr.ts).
    hotUpdate(options) {
      return hotUpdate(this.environment.name, options, (file) => fileRe.test(file), edits, (file) => [...(iconReaders.get(file) ?? [])])
    },
    // Pages through the server entry, redirects, components and layouts added or removed (dev-server.ts).
    // order 'pre': before Vite's console forwarding registers its listener (dev-server.ts's guardForwardConsole); the
    // middleware comes in the function returned, after Vite's own, as before.
    configureServer: { order: 'pre', handler(server) {
      devServer = server
      // A component added or removed can change the automatic names.
      server.watcher.on('add', files.forget!)
      server.watcher.on('unlink', files.forget!)
      return configureDev(server, files, options, (file) => fileRe.test(file), devtools)
    } },
  }
}

/**
 * head.tags, checked when the plugin is made (#2116): Vite loads vite.config.ts without type-checking it, and a wrong
 * shape otherwise fails every request inside the handler, with an error that names neither the option nor the entry.
 */
function checkHeadTags(tags: unknown): void {
  if (tags === undefined) return
  const got = (v: unknown) => { try { return JSON.stringify(v) ?? String(v) } catch { return String(v) } }
  if (!Array.isArray(tags)) throw new Error(`clarusjs: head.tags must be a list of tags, such as [['meta', { name: 'description', content: 'Hello' }]]; got ${got(tags)}`)
  tags.forEach((tag: unknown, i) => {
    const at = `head.tags[${i}]`
    if (!Array.isArray(tag)) throw new Error(`clarusjs: ${at} must be a tag, [name, attributes, content?], such as ['meta', { name: 'description', content: 'Hello' }]; got ${got(tag)}`)
    const [name, attrs, content] = tag as unknown[]
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]*$/i.test(name)) throw new Error(`clarusjs: ${at}[0], the tag's name, must be a name such as 'meta', got ${got(name)}`)
    if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) throw new Error(`clarusjs: ${at}[1], the attributes, must be an object such as { name: 'description' }, got ${got(attrs)}`)
    for (const [key, value] of Object.entries(attrs)) {
      if (typeof value !== 'string' && value !== true) throw new Error(`clarusjs: ${at}[1].${key} must be a string, or true for an attribute with no value, got ${got(value)}`)
    }
    if (content !== undefined && typeof content !== 'string') throw new Error(`clarusjs: ${at}[2], the content, must be a string, got ${got(content)}`)
  })
}

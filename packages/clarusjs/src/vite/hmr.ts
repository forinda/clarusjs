// Dev updates: what the browser gets after an edit. An edit that changed only a component's <style> updates just its
// stylesheet (#728); an island swaps itself in place (#53); anything else only the server sees re-renders the page,
// which the dev script (runtime/dev.ts) morphs in place: a soft reload. A tab without it gets a full reload.
import { readFileSync } from 'node:fs'
import { isRunnableDevEnvironment, type EnvironmentModuleNode, type HotUpdateOptions, type ViteDevServer } from 'vite'
import { parse, slotNames } from '../compiler/parse.ts'
import { ENTRY } from './shared.ts'

export type StyleEdits = {
  /** A component compiled from this source: the baseline its next edit is compared with. */
  compiled(file: string, source: string): void
  /** Did the file's latest edit change only the CSS inside its <style> blocks? Asked once per edit by each environment. */
  styleOnly(file: string): boolean
  /** Did it gain its first <style>, or lose its last? The pages' stylesheet links change, so the page reloads. */
  linksChanged(file: string): boolean
  /** Did its named slots change? The pages under a layout route their fills by them when they compile (#1735). */
  slotsChanged(file: string): boolean
  /**
   * Might the server entry change (#889 P2): its imports, tags, stylesheets, data imports, layout or whether it has a
   * <style>? Only a .tscl file that parses before and after can say no; anything else rebuilds it.
   */
  entryChanged(file: string): boolean
}

/** Tells an edit that only changed a component's styles from one that changed its markup. */
export function styleEdits(): StyleEdits {
  const compiledSource = new Map<string, string>()
  const verdicts = new Map<string, { text: string; styleOnly: boolean; linksChanged: boolean; slotsChanged: boolean; entryChanged: boolean }>()
  // The source without the component's own (top-level) <style> blocks, by the parser's spans (#824): a <style> inside
  // markup (a page's <head>) is HTML, and a '<style>' string in a <script> is script. undefined: it doesn't parse.
  const split = (text: string): { rest: string; styled: boolean; slots: string; entry: string } | undefined => {
    let parsed: ReturnType<typeof parse>
    try { parsed = parse(text, 'x.tscl') } catch { return undefined }
    const { styles } = parsed
    let rest = ''
    let from = 0
    for (const s of styles) {
      rest += text.slice(from, s.tag)
      from = s.start + s.css.length + '</style>'.length
    }
    // What the server entry reads from a component (graph.ts's pageGraph, styles.ts): every element's tag (a component
    // by its automatic name, or not), so the set errs towards a rebuild.
    const tags = [...new Set(JSON.stringify(parsed.nodes).match(/"tag":"[^"]*"/g) ?? [])].sort()
    const specs = (list: { from: string }[]) => list.map((i) => i.from)
    // A component import's binding too: renamed, its tag may fall back to an automatic component.
    const entry = JSON.stringify([parsed.imports.map((i) => [i.name, i.from]), specs(parsed.cssImports), specs(parsed.dataImports), parsed.layout, parsed.extends?.tag, styles.some((s) => s.css.trim()), tags])
    // The slots it exposes, as layoutSlotsOf reads them (graph.ts: not those inside its own fills), then its fills.
    return { rest: rest + text.slice(from), styled: styles.length > 0, slots: slotNames(parsed.nodes.filter((n) => n.type !== 'fill')).join() + '|' + parsed.nodes.flatMap((n) => (n.type === 'fill' ? [n.name] : [])).join(), entry }
  }
  const verdict = (file: string) => {
    let text: string
    try { text = readFileSync(file, 'utf8') } catch { return { styleOnly: false, linksChanged: false, slotsChanged: false, entryChanged: true } }
    const known = verdicts.get(file)
    if (known?.text === text) return known
    const before = compiledSource.get(file)
    const [was, now] = before === undefined ? [] : [split(before), split(text)]
    const linksChanged = !!was && !!now && was.styled !== now.styled
    // A first <style>, or the last one gone, isn't style-only either: the page needs a link added or removed.
    const styleOnly = !!was && !!now && !linksChanged && now.styled && was.rest === now.rest
    const slotsChanged = !!was && !!now && was.slots !== now.slots
    const entryChanged = !file.endsWith('.tscl') || !was || !now || was.entry !== now.entry
    const result = { text, styleOnly, linksChanged, slotsChanged, entryChanged }
    verdicts.set(file, result)
    return result
  }
  return {
    compiled: (file, source) => { compiledSource.set(file, source) },
    styleOnly: (file) => verdict(file).styleOnly,
    linksChanged: (file) => verdict(file).linksChanged,
    slotsChanged: (file) => verdict(file).slotsChanged,
    entryChanged: (file) => verdict(file).entryChanged,
  }
}

// The browser tabs whose dev script runs (it sends clarusjs:soft once loaded), by their raw socket: Vite hands custom
// event listeners a wrapper that isn't the client in server.ws.clients, but both carry the same socket.
const soft = new WeakSet<object>()

// Listen for tabs that can take a soft reload.
export function trackSoft(server: ViteDevServer): void {
  server.ws.on('connection', (socket: { on(e: 'message', f: (raw: unknown) => void): void }) => socket.on('message', (raw) => {
    try { if (JSON.parse(String(raw)).event === 'clarusjs:soft') soft.add(socket) } catch {}
  }))
}

// Re-render the open pages: a soft reload where the dev script runs; elsewhere (Vite's error page, a tab still loading,
// one opted out) a full reload, unless `full` is false (the island swaps itself). `t` keys the render (shared with the
// island swaps of the same edit); the morph leaves `islands` (their client modules' paths) to those swaps.
export function reloadPages(server: ViteDevServer, data: { t: number; islands: string[] }, full = true): void {
  const clients = [...server.ws.clients]
  if (!clients.some((c) => soft.has(c.socket))) return void (full && server.environments.client.hot.send({ type: 'full-reload' }))
  for (const c of clients) {
    if (soft.has(c.socket)) c.send({ type: 'custom', event: 'clarusjs:reload', data })
    else if (full) c.send({ type: 'full-reload' })
  }
}

/**
 * The plugin's hotUpdate, for the environment `environment`. A change the server's modules see (a page, a layout, a
 * component, a loader) re-renders the open pages. Changes the browser has loaded also go through its own HMR (islands
 * swap in place). Loaded means a module it imported (with an id): a stylesheet that only watches the file (Tailwind
 * scanning a template for classes) puts a file-only entry in the browser's graph, and updates the CSS but not the markup.
 */
export function hotUpdate(environment: string, options: HotUpdateOptions, isComponent: (file: string) => boolean, edits: StyleEdits, mapReaders: (file: string) => string[] = () => []): EnvironmentModuleNode[] | void {
  const { file, server, timestamp } = options
  let { modules } = options
  // A module <icon [map]>s import their maps from (#2135): the components reading it compile again, as if edited
  const readers = mapReaders(file)
  if (readers.length) {
    const graph = server.environments[environment]?.moduleGraph
    const more = readers.flatMap((c) => [...(graph?.getModulesByFile(c) ?? [])])
    for (const m of more) graph!.invalidateModule(m)
    if (environment === 'client') return [...modules, ...more]
    modules = [...modules, ...more]
  }
  // Only the CSS in its <style> changed (#728): Vite's update of its stylesheet (note.tscl.css) is all the page needs.
  // No reload, no island swap; the server's compiled markup is unchanged. (The stylesheet watches the component: its
  // update comes from the file's watch entry, kept; an island's module isn't.)
  if (isComponent(file) && edits.styleOnly(file)) return environment === 'client' ? modules.filter((m) => !(m.id && m.type === 'js')) : []
  if (environment !== 'ssr' || !modules.length) return
  // Which components a page uses, and which have a <style>, may have changed: the server entry recomputes its
  // stylesheet links on the next request.
  const env = server.environments.ssr
  const invalidate = (mod: EnvironmentModuleNode | undefined) => {
    if (!mod) return
    env.moduleGraph.invalidateModule(mod)
    if (isRunnableDevEnvironment(env) && mod.id) { const evaluated = env.runner.evaluatedModules.getModuleById(mod.id); if (evaluated) env.runner.evaluatedModules.invalidateModule(evaluated) }
  }
  // Only when what it's generated from may have changed (#889 P2): a text edit re-renders through the entry as it is.
  if (!isComponent(file) || edits.entryChanged(file)) invalidate(env.moduleGraph.getModuleById('\0' + ENTRY))
  // A layout's named slots changed (#1735): the pages importing it compile again, to route their fills by the new ones.
  if (isComponent(file) && edits.slotsChanged(file)) for (const m of modules) m.importers.forEach(invalidate)
  // The islands the browser will swap itself for this edit: its modules that accept their own updates, from the file up.
  const islands = new Set<string>()
  const seen = new Set<EnvironmentModuleNode>()
  const walk = (m: EnvironmentModuleNode) => {
    if (seen.has(m)) return
    seen.add(m)
    if (m.id && m.type === 'js' && m.isSelfAccepting) islands.add(server.config.base.replace(/\/$/, '') + m.url.replace(/\?.*$/, ''))
    else m.importers.forEach(walk)
  }
  const client = server.environments.client.moduleGraph.getModulesByFile(file)
  client?.forEach(walk)
  // Without the dev script: an island swaps itself, but its swap adds no <link>: a first <style> (or the last gone) reloads.
  const island = [...(client ?? [])].some((m) => m.id && m.type === 'js')
  reloadPages(server, { t: timestamp, islands: [...islands] }, !island || (isComponent(file) && edits.linksChanged(file)))
}

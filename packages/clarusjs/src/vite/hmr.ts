// Dev updates: what the browser gets after an edit. An edit that changed only a component's <style> updates just its
// stylesheet (#728); an island swaps itself in place (#53); anything else only the server sees re-renders the page,
// which the dev script (runtime/dev.ts) morphs in place: a soft reload. A tab without it gets a full reload.
import { readFileSync } from 'node:fs'
import { isRunnableDevEnvironment, type EnvironmentModuleNode, type HotUpdateOptions, type ViteDevServer } from 'vite'
import { parse } from '../compiler/parse.ts'
import { ENTRY } from './shared.ts'

export type StyleEdits = {
  /** A component compiled from this source: the baseline its next edit is compared with. */
  compiled(file: string, source: string): void
  /** Did the file's latest edit change only the CSS inside its <style> blocks? Asked once per edit by each environment. */
  styleOnly(file: string): boolean
  /** Did it gain its first <style>, or lose its last? The pages' stylesheet links change, so the page reloads. */
  linksChanged(file: string): boolean
}

/** Tells an edit that only changed a component's styles from one that changed its markup. */
export function styleEdits(): StyleEdits {
  const compiledSource = new Map<string, string>()
  const verdicts = new Map<string, { text: string; styleOnly: boolean; linksChanged: boolean }>()
  // The source without the component's own (top-level) <style> blocks, by the parser's spans (#824): a <style> inside
  // markup (a page's <head>) is HTML, and a '<style>' string in a <script> is script. undefined: it doesn't parse.
  const split = (text: string): { rest: string; styled: boolean } | undefined => {
    let styles: ReturnType<typeof parse>['styles']
    try { ({ styles } = parse(text, 'x.tscl')) } catch { return undefined }
    let rest = ''
    let from = 0
    for (const s of styles) {
      rest += text.slice(from, s.tag)
      from = s.start + s.css.length + '</style>'.length
    }
    return { rest: rest + text.slice(from), styled: styles.length > 0 }
  }
  const verdict = (file: string) => {
    let text: string
    try { text = readFileSync(file, 'utf8') } catch { return { styleOnly: false, linksChanged: false } }
    const known = verdicts.get(file)
    if (known?.text === text) return known
    const before = compiledSource.get(file)
    const [was, now] = before === undefined ? [] : [split(before), split(text)]
    const linksChanged = !!was && !!now && was.styled !== now.styled
    // A first <style>, or the last one gone, isn't style-only either: the page needs a link added or removed.
    const styleOnly = !!was && !!now && !linksChanged && now.styled && was.rest === now.rest
    const result = { text, styleOnly, linksChanged }
    verdicts.set(file, result)
    return result
  }
  return {
    compiled: (file, source) => { compiledSource.set(file, source) },
    styleOnly: (file) => verdict(file).styleOnly,
    linksChanged: (file) => verdict(file).linksChanged,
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
export function hotUpdate(environment: string, { file, modules, server, timestamp }: HotUpdateOptions, isComponent: (file: string) => boolean, edits: StyleEdits): EnvironmentModuleNode[] | void {
  // Only the CSS in its <style> changed (#728): Vite's update of its stylesheet (note.tscl.css) is all the page needs.
  // No reload, no island swap; the server's compiled markup is unchanged. (The stylesheet watches the component: its
  // update comes from the file's watch entry, kept; an island's module isn't.)
  if (isComponent(file) && edits.styleOnly(file)) return environment === 'client' ? modules.filter((m) => !(m.id && m.type === 'js')) : []
  if (environment !== 'ssr' || !modules.length) return
  // Which components a page uses, and which have a <style>, may have changed: the server entry recomputes its
  // stylesheet links on the next request.
  const entry = '\0' + ENTRY
  const env = server.environments.ssr
  const mod = env.moduleGraph.getModuleById(entry)
  if (mod) env.moduleGraph.invalidateModule(mod)
  if (isRunnableDevEnvironment(env)) { const evaluated = env.runner.evaluatedModules.getModuleById(entry); if (evaluated) env.runner.evaluatedModules.invalidateModule(evaluated) }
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

// render(name, props): any view under src/ rendered to HTML from server code (a loader, an endpoint, a script that
// imports the built server). The server entry registers the views; `clarusjs check` writes .clarusjs/views.d.ts,
// which types each name with that view's inputs.

import { baseUrl } from '../runtime/attrs.ts'
import { attrHtml, escape, HTML } from '../runtime/html.ts'
import { maskRaw } from './swap.ts'
import { htmlToText } from './text.ts'

// The site's base (Vite's), for the URL attributes h() writes: the handler sets it.
// The base h() gives URLs: the handler's own, for the whole request (load() and render; createHandler() keeps it in an
// AsyncLocalStorage), so two handlers in one process, or overlapping requests, don't mix theirs. Outside a request:
// the build's (#2233), else '/'.
const requestBase = () => (globalThis as { __clViewBase?: { getStore(): string | undefined } }).__clViewBase?.getStore()
/** @internal createHandler() calls this with its base. */
type View = { render(props?: object, slots?: Record<string, string>): string | Promise<string> } // async: a <script server> that awaits (#430)
type Registry = Record<string, () => Promise<View>>

/**
 * View name → inputs. Filled in by the generated .clarusjs/views.d.ts (declaration merging).
 * @stability stable
 * @see https://clarusjs.com/reference/server#render
 */
export interface Views {}

/**
 * Without the generated registry any name is accepted; with it, only real views.
 * @stability stable
 * @see https://clarusjs.com/reference/server#render
 */
export type ViewName = [keyof Views] extends [never] ? string : Extract<keyof Views, string>
/**
 * A view's props: its inputs, from the generated registry.
 * @stability stable
 * @see https://clarusjs.com/reference/server#render
 */
export type ViewProps<N> = N extends keyof Views ? Views[N] : Record<string, unknown>
/**
 * A view's props as render() takes them: left out when the view requires none (#2235).
 * @stability stable
 * @see https://clarusjs.com/reference/server#render
 */
export type ViewArgs<N> = {} extends ViewProps<N> ? [props?: ViewProps<N>] : [props: ViewProps<N>]

/** '/src/components/pill.tscl' → 'components/pill' @internal */
export function viewName(file: string): string {
  return file.replace(/^.*?\/src\//, '').replace(/\.[^./]+$/, '')
}

// Each built server's views (#2224), by an id the build gives (the same across a dev reload, another for another app):
// its views and their CSS, its base and its site's URL. A request uses its handler's (the one registered before the
// handler was made); outside one, the only one. On globalThis: the bundled server and an app's own
// `import 'clarusjs/views'` may be two copies of this module.
const cssSaid = new Set<string>()
type App = { views: Map<string, () => Promise<View>>; css?: Map<string, () => Promise<string[]>>; base?: string; site?: string }
const g = globalThis as { __clViewApps?: Map<string, App>; __clViewsLast?: string; __clViewApp?: { getStore(): string | undefined } }
const apps = () => (g.__clViewApps ??= new Map())
function app(): App | undefined {
  const all = apps()
  const id = g.__clViewApp?.getStore()
  if (id !== undefined && all.has(id)) return all.get(id)
  if (all.size > 1) throw new Error(`clarusjs: ${all.size} built servers are loaded in this process, each with its own views: render() outside a request can't tell whose. Render inside a request, or load one server per process`)
  return all.values().next().value
}
// The same, or none when it can't tell: for what has a default (h()'s base)
const quietApp = () => { try { return app() } catch { return undefined } }

/** Called by the server entry with import.meta.glob('/src/**\/*.tscl') and each engine's views. @internal */
export function registerViews(files: Registry, meta: { id?: string; base?: string; site?: string } = {}): void {
  const views = new Map<string, () => Promise<View>>()
  const from = new Map<string, string>()
  for (const [file, load] of Object.entries(files)) {
    const name = viewName(file)
    // a .tscl and a template (or two engines' templates) with one name: render(name) couldn't tell them apart. Two
    // .tscl views with one name (page folders in two src/ trees, #2122 review) stay as before: the later one.
    // ponytail: a page folder outside src/ shares its names with src/'s; distinct names for those would change render()
    const prev = from.get(name)
    if (prev && !(prev.endsWith('.tscl') && file.endsWith('.tscl'))) throw new Error(`clarusjs: two views are named "${name}": ${prev} and ${file}. Rename one`)
    from.set(name, file)
    views.set(name, load)
  }
  const id = meta.id ?? ''
  apps().set(id, { views, base: meta.base, site: meta.site })
  g.__clViewsLast = id
}

/**
 * What an engine module's render function gets besides the template and the data: the template's file (from the app
 * root, `/src/emails/welcome.ejs`) and `load(path, from?)`, which gives another of the engine's templates (an include,
 * a partial) by a path from the root or relative to `from` (another template's file, for a nested include; by default
 * this one), with or without its extension; undefined if there's none.
 * @stability stable
 * @see https://clarusjs.com/reference/server#template-engines
 */
export type EngineContext = { file: string; load(path: string, from?: string): string | undefined }
/**
 * An engine module's default export (#2120): renders a template's text with the data `render(name, data)` was given.
 * It runs in the built server. Escaping is the engine's: clarusjs inserts what it returns as it is.
 * @stability stable
 * @see https://clarusjs.com/reference/server#template-engines
 */
export type EngineRender = (template: string, data: Record<string, unknown>, context: EngineContext) => string | Promise<string>

// a path from `dir` (or from the root, when it starts with /), with . and .. resolved; null once it leaves the root
const joinPath = (dir: string, path: string): string | null => {
  const out = path.startsWith('/') ? [] : dir.split('/').filter(Boolean)
  for (const part of path.split('/')) {
    if (part === '..') { if (!out.pop()) return null } else if (part && part !== '.') out.push(part)
  }
  return '/' + out.join('/')
}

/** An engine's templates (file → text, from the server entry's glob) as views rendered by `engine`. @internal */
export function engineViews(templates: Record<string, string>, engine: EngineRender): Registry {
  const ext = (file: string) => /\.[^./]+$/.exec(file)?.[0] ?? ''
  const views: Registry = {}
  for (const [file, template] of Object.entries(templates)) {
    // only these templates: a path that leaves them, or the root, is no template
    const load = (path: string, from = file) => {
      const at = joinPath(from.slice(0, from.lastIndexOf('/')), path)
      return at === null ? undefined : templates[at] ?? templates[at + ext(file)]
    }
    views[file] = async () => ({ render: (props?: object) => engine(template, (props ?? {}) as Record<string, unknown>, { file, load }) })
  }
  return views
}

/**
 * Render a view (any `.tscl` under src/, by its path without the extension) to HTML, from server code: a `load()`,
 * an endpoint, a script importing the built server. Its props are checked against its inputs once `clarusjs check`
 * has generated the registry.
 * @example
 * ```ts
 * import { render } from 'clarusjs/views'
 * const html = await render('components/pill', { text: 'new' })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#render
 */
export async function render<N extends ViewName>(name: N, ...[props = {} as ViewProps<N>]: ViewArgs<N>): Promise<string> {
  const views = app()?.views
  if (!views) throw new Error("clarusjs: no views are registered; render() runs in server code, after the server entry has loaded. In a test, call loadViews() from 'clarusjs/testing' first")
  const load = views.get(name)
  if (!load) throw new Error(`clarusjs: no view "${name}"; views: ${[...views.keys()].sort().join(', ')}`)
  return (await load()).render(props as object)
}

/** Called by the server entry: each .tscl view's CSS, loaded when it's rendered as a document. @internal */
export function registerViewStyles(files: Record<string, () => Promise<string[]>>, id = g.__clViewsLast ?? ''): void {
  const own = apps().get(id) ?? { views: new Map() }
  own.css = new Map(Object.entries(files).map(([file, load]) => [viewName(file), load]))
  apps().set(id, own)
}

/**
 * `renderDocument()`'s options.
 * @stability stable
 * @see https://clarusjs.com/reference/server#renderdocument
 */
export type DocumentOptions = {
  /** Gets the whole document and returns what renderDocument() gives: a CSS inliner for email (juice), say. */
  transform?(html: string): string | Promise<string>
}

/**
 * Render a view as a whole HTML document, for an email or a file: a doctype, its `<cl-head>` contents in the head, and
 * the view's and its components' CSS in one `<style>` there (the CSS a page gets). A view that is a document already
 * (`<html>…`) keeps its own; one that isn't is wrapped. `transform` runs last (an inliner such as juice). A view that
 * renders an island is refused: a document such as an email runs no JavaScript.
 * @example
 * ```ts
 * import { renderDocument } from 'clarusjs/views'
 * const html = await renderDocument('emails/welcome', { name })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#renderdocument
 */
export async function renderDocument<N extends ViewName>(name: N, ...args: [...ViewArgs<N>, options?: DocumentOptions]): Promise<string> {
  const [props = {}, options = {}] = args as unknown as [object | undefined, DocumentOptions | undefined]
  let body = (await render<N>(name, ...([props] as ViewArgs<N>))).trim()
  // Real tags only (#2122 review): comments and raw text (scripts, styles, titles) blanked, at the same offsets
  const island = /<cl-island\b[^>]*\bc="([^"]*)"/.exec(maskRaw(body))
  if (island) throw new Error(`clarusjs: renderDocument("${name}") rendered an island (${island[1]}): a document such as an email runs no JavaScript. Render the island's state as HTML, or use render() for part of a page`)
  // Its <cl-head> tags go to the head, as a page's do
  let moved = ''
  const heads = [...maskRaw(body).matchAll(/<cl-head\b[^>]*>[\s\S]*?<\/cl-head\s*>/gi)]
  for (const m of heads.reverse()) {
    const block = body.slice(m.index, m.index + m[0].length)
    moved = block.replace(/^<cl-head\b[^>]*>|<\/cl-head\s*>$/gi, '').trim() + moved
    body = body.slice(0, m.index) + body.slice(m.index + m[0].length)
  }
  // A <style>'s text can't end its element early (the CSS is the app's own, but a string in it could hold `</style`)
  const sheets = (await app()?.css?.get(name)?.()) ?? []
  const css = sheets.filter(Boolean).join('\n').replace(/<\/style/gi, '<\\/style')
  // Sheets to load, all of them empty: Vitest leaves CSS out unless its config sets css (#2194). Said once per view.
  if (sheets.length && !css && (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.VITEST && !cssSaid.has(name)) {
    cssSaid.add(name)
    console.warn(`clarusjs: renderDocument(): ${name}'s CSS came back empty. In Vitest, set test.css: true in its config to keep it`)
  }
  const head = moved + (css ? `<style>${css}</style>` : '')
  const masked = maskRaw(body)
  const html = /<html\b[^>]*>/i.exec(masked)
  let doc: string
  if (html) {
    const end = /<\/head\s*>/i.exec(masked)
    const at = end ? end.index : html.index + html[0].length
    // A head made here gets the charset, as the wrapped case does (#2236): a mail client may guess otherwise
    doc = end ? (head ? body.slice(0, at) + head + body.slice(at) : body) : body.slice(0, at) + `<head><meta charset="utf-8">${head}</head>` + body.slice(at)
    if (!/^<!doctype/i.test(doc)) doc = `<!doctype html>\n${doc}`
  } else doc = `<!doctype html>\n<html><head><meta charset="utf-8">${head}</head><body>${body}</body></html>`
  return options.transform ? options.transform(doc) : doc
}

/**
 * Render a view as plain text, for the text part of an email beside `renderDocument()`'s HTML: the same view and data,
 * its blocks as paragraphs, headings underlined, list items marked, a link's address after its text, an image's alt.
 * The head, styles and scripts are left out.
 * @example
 * ```ts
 * import { renderDocument, renderText } from 'clarusjs/views'
 * const [html, text] = await Promise.all([renderDocument('emails/receipt', { name }), renderText('emails/receipt', { name })])
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#rendertext
 */
export async function renderText<N extends ViewName>(name: N, ...[props = {} as ViewProps<N>]: ViewArgs<N>): Promise<string> {
  // a root-relative link against the site's URL, where the build knows it (#2237)
  return htmlToText(await render<N>(name, ...([props] as ViewArgs<N>)), quietApp()?.site)
}

/**
 * HTML that `h()` built: a template's `{{ }}` inserts it as it is (any other value is escaped). Only `h()` makes one,
 * from escaped parts; data (JSON) can't. It's for server-rendered pages and components: it can't be sent to the
 * browser (an island's props, a client route's data).
 * @stability stable
 * @see https://clarusjs.com/reference/server#h
 */
export type Html = { readonly [HTML]: true; readonly html: string; toString(): string }
/**
 * What `h()` takes as children: text (escaped), `h()` results, numbers, nothing (null, false), and lists of these.
 * @stability stable
 * @see https://clarusjs.com/reference/server#h
 */
export type Children = Html | string | number | boolean | null | undefined | Promise<Html> | Children[]

const html = (s: string): Html => ({ [HTML]: true, html: s, toString: () => s })
const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'source', 'track', 'wbr'])
// Tags that load or run things: in a .tscl view, where the compiler's rules apply, not from code.
const REFUSED = new Set(['script', 'style', 'iframe', 'frame', 'object', 'embed', 'base', 'link', 'meta', 'template'])

async function childrenHtml(children: Children): Promise<string> {
  const c = await children
  if (c == null || typeof c === 'boolean') return ''
  if (Array.isArray(c)) return (await Promise.all(c.map(childrenHtml))).join('')
  return escape(c) // text escaped; h()'s output inserted as it is
}

/**
 * Build HTML in server code: an element (`'p'`, `'div'`), or a view (any `.tscl` under src/, by its path:
 * `'components/card'`), with props or attributes and children. Text is escaped and attributes are URL-checked, as in
 * templates; `h()` results nest. Put the result in a page through `load()`: `{{ }}` inserts it as HTML. Take view and
 * tag names from your own list, never from request data or a database.
 * @param name An element's tag, or a view's name (it has a `/`).
 * @param props A view's inputs, or an element's attributes (`on*`, `srcdoc` refused).
 * @param children The default slot's (or element's) content; for a view, an object fills named slots.
 * @example
 * ```ts
 * // src/pages/index.load.ts
 * import { h } from 'clarusjs/views'
 * export async function load() {
 *   const picked = await getWidgets() // [{ view: 'components/chart', props: {…} }, …]
 *   return { widgets: await h('div', { class: 'grid' }, picked.map((w) => h(w.view, w.props))) }
 * }
 * // src/pages/index.tscl: const { widgets } = defProps<{ widgets: any }>() … <main>{{ widgets }}</main>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#h
 */
export async function h<N extends ViewName>(name: N | (string & {}), props: (N extends ViewName ? ViewProps<N> : never) | Record<string, unknown> = {}, children: Children | Record<string, Children> = []): Promise<Html> {
  if (name.includes('/')) {
    const views = app()?.views
    const load = views?.get(name)
    if (!load) throw new Error(`clarusjs: no view "${name}"${views ? `; views: ${[...views.keys()].sort().join(', ')}` : ' (h() runs in server code, after the server entry has loaded)'}`)
    const named = children && typeof children === 'object' && !Array.isArray(children) && !(children as { [HTML]?: unknown })[HTML] && !(children instanceof Promise)
    const slots: Record<string, string> = {}
    // All at once, so every slot's failure is observed (one rejected slot doesn't leave another's unhandled).
    const entries = Object.entries(named ? (children as Record<string, Children>) : { default: children as Children })
    const filled = await Promise.all(entries.map(([, content]) => childrenHtml(content)))
    entries.forEach(([slot], k) => { if (filled[k]) slots[slot] = filled[k]! }) // only slots with content: a view without a <slot /> takes no children
    return html(await (await load()).render(props as object, Object.keys(slots).length ? slots : undefined))
  }
  const tag = name.toLowerCase()
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) throw new Error(`h(): "${name}" isn't a tag or a view name (views have a /, such as "components/card")`)
  // cl-*: clarusjs's own markup (a cl-island loads and runs the script at its src).
  if (REFUSED.has(tag) || tag.startsWith('cl-')) throw new Error(`h(): <${tag}> loads or runs things: write it in a .tscl view, where the compiler checks it`)
  if (children && typeof children === 'object' && !Array.isArray(children) && !(children as { [HTML]?: unknown })[HTML] && !(children instanceof Promise)) throw new Error(`h(): named slots are for views; <${tag}> takes a list of children`)
  let attrs = ''
  for (const [key, value] of Object.entries(props as Record<string, unknown>)) {
    if (!/^[^\s"'>/=]+$/.test(key)) throw new Error(`h(): "${key}" isn't an attribute name`)
    if (/^on/i.test(key) || key.toLowerCase() === 'srcdoc') throw new Error(`h(): "${key}" can't be set from code (event handlers and srcdoc run code); use a .tscl view`)
    // a root-relative URL gets the site's base, as in templates; outside a request, the build's (#2233)
    attrs += attrHtml(key, baseUrl(requestBase() ?? quietApp()?.base ?? '/', key, value), tag)
  }
  const inner = await childrenHtml(children as Children)
  if (VOID.has(tag) && inner) throw new Error(`h(): <${tag}> can't have children`)
  return html(VOID.has(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${inner}</${tag}>`)
}

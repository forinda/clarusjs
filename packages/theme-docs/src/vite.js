// themeDocs(): the Vite plugin that reads src/pages for the sidebar, in Node, and serves the result as
// `virtual:theme-docs/pages`, so the sidebar data (not the files) reaches pages rendered in the browser too.
// Plain JavaScript: vite.config loads it from node_modules, where Node doesn't strip types. Types are the JSDoc here;
// vite.d.ts is generated from it (pnpm types; typecheck and prepack run it).
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'clarusjs/compiler'
import { gitDates } from 'clarusjs/vite'
import { CHUNK, termFile, terms } from './search.js'
import { plan } from './versions.js'
import { PARTS, partFile, staleCopies } from './eject.js'

const ID = 'virtual:theme-docs/pages'
const VERSIONS_ID = 'virtual:theme-docs/versions'

/**
 * @typedef {object} Options
 * @property {string} [pages] the pages folder, from the Vite root (default src/pages)
 * @property {boolean} [search] false: no search index (it's written to the client output's search/ after the build)
 * @property {LlmsOptions} [llms] write llms.txt and llms-full.txt to the client output after the build (llmstxt.org)
 * @property {VersionsOptions} [versions] versioned docs: the version menu, from versions.json next to the Vite config
 *   (`import versions from 'virtual:theme-docs/versions'`, passed as the theme config's `versions`); archived versions are
 *   built and added by the clarusjs-docs-versions command (https://clarusjs.com/docs-sites/versioned-docs)
 * @property {Partial<Record<PartName, string>>} [components] parts of the layout replaced by files of the site's own, from
 *   the Vite root: `{ header: '/src/theme/header.tscl' }`. Each gets the inputs and slots the theme's part gets.
 */

/** @typedef {'header' | 'sidebar' | 'contents' | 'pageFooter' | 'footer' | 'tabBar' | 'localNav' | 'megaMenu'} PartName */
/**
 * @typedef {object} VersionsOptions
 * @property {string} current the live docs' version, as the menu shows it ('v0.20.0')
 * @property {{ label: string, href: string }[]} [links] more rows at the end of the menu (release notes, a changelog)
 * @property {number} [menu] list at most this many archived versions in the menu, newest first (the rest: `all`)
 * @property {string} [all] a page listing every version (with the theme's version-list.tscl): an "All versions" row
 */

/**
 * @typedef {object} LlmsOptions
 * @property {string} title the site's name, the file's heading
 * @property {string} [summary] one or two sentences about the site
 * @property {string} [site] the public address (https://example.com): links are absolute with it, root-relative without
 */

const PARTS_DIR = fileURLToPath(new URL('./parts/', import.meta.url))
const real = (/** @type {string} */ p) => { try { return realpathSync(p) } catch { return p } }

/**
 * A .tscl file's inputs (name, and whether it has a default) and slot names ('default' for the unnamed one).
 * @param {string} file
 */
function contractOf(file) {
  const parsed = parse(readFileSync(file, 'utf8'), file)
  /** @type {Set<string>} */
  const slots = new Set()
  /** @param {any[]} nodes */
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.type === 'element' && n.tag === 'slot') {
        const name = n.attrs.find((/** @type {any} */ a) => a.name === 'name' && a.kind === 'static')
        slots.add(name ? String(name.value) : 'default')
      }
      for (const key of ['children', 'empty']) if (Array.isArray(n[key])) walk(n[key])
      if (n.type === 'if') for (const b of n.branches) walk(b.children)
    }
  }
  walk(parsed.nodes)
  return { inputs: parsed.inputs.map((i) => ({ name: i.name, required: i.default === undefined })), slots }
}

/**
 * The site's replacements for the layout's parts, as absolute paths by part file, checked against the parts they
 * replace: every part named exists, every file exists, a replacement needs no input the layout doesn't pass, and has
 * every slot the layout fills.
 * @param {Partial<Record<string, string>>} components
 * @param {string} root
 * @returns {Map<string, string>}
 */
function overridesOf(components, root) {
  /** @type {Map<string, string>} */
  const out = new Map()
  for (const [key, path] of Object.entries(components)) {
    const part = partFile(key)
    if (!part) throw new Error(`themeDocs: components.${key} isn't a part of the theme; the parts are ${Object.keys(PARTS).join(', ')}`)
    if (!path) continue
    // /src/… is the site's (as Vite reads it); an absolute file path (fileURLToPath(new URL(…))) is read as it is (#2037)
    const inRoot = resolve(root, path.startsWith('/') ? '.' + path : path)
    const file = !existsSync(inRoot) && isAbsolute(path) && existsSync(path) ? path : inRoot
    if (!existsSync(file)) throw new Error(`themeDocs: components.${key}: no file at ${path}`)
    const theirs = contractOf(join(PARTS_DIR, part))
    const mine = contractOf(file)
    const passed = new Set(theirs.inputs.map((i) => i.name))
    for (const i of mine.inputs) {
      if (i.required && !passed.has(i.name)) throw new Error(`themeDocs: components.${key} (${path}) requires @input ${i.name}, which the layout never passes: give it a default, or remove it`)
    }
    for (const slot of theirs.slots) {
      if (!mine.slots.has(slot)) throw new Error(`themeDocs: components.${key} (${path}) has no ${slot === 'default' ? '<slot />' : `<slot name="${slot}">`}, which the layout fills`)
    }
    out.set(real(join(PARTS_DIR, part)), file)
  }
  return out
}

/**
 * Reads the pages for the sidebar (served as `virtual:theme-docs/pages`) and writes the search index after the build.
 * @param {Options} [options]
 * @returns {import('vite').Plugin}
 */
export function themeDocs(options = {}) {
  let dir = resolve(options.pages ?? 'src/pages')
  /** @type {Map<string, string>} */
  let overrides = new Map()
  /** @type {import('./versions.js').VersionsFile} */
  let versionsFile = {}
  /** @type {Set<string>} */
  const warned = new Set()
  return {
    name: 'clarusjs:theme-docs',
    // Before Vite resolves the layout's relative import of a part itself.
    enforce: 'pre',
    // The replacements, for clarusjs to find like its own components (their styles and islands): no page imports
    // them by path, and they may be outside src/.
    api: {
      /** @param {string} root */
      clarusComponents: (root) => [...overridesOf(options.components ?? {}, root).values()],
      // Archived versions are other builds, unpacked into this one after it (retired ones redirect): not missing pages.
      clarusLinksIgnore: () => (versionsFile.versions ?? []).map((a) => `/v${a.version}/`),
    },
    // mermaid (an optional peer, for diagrams) pre-bundled when the site has it: otherwise dev finds it at the first
    // diagram, re-optimizes and reloads the page, and a diagram whose import was in flight shows its source
    /** @param {{ root?: string }} userConfig */
    config(userConfig) {
      // node_modules/mermaid from the root up, as Vite resolves it (not require.resolve: pnpm run's NODE_PATH would find
      // it in the workspace's store for a site that doesn't depend on it)
      for (let d = resolve(userConfig.root ?? process.cwd()); ; d = dirname(d)) {
        if (existsSync(join(d, 'node_modules/mermaid/package.json'))) return { optimizeDeps: { include: ['mermaid'] } }
        if (dirname(d) === d) return undefined
      }
    },
    /** @param {import("vite").ResolvedConfig} config */
    configResolved(config) {
      dir = resolve(config.root, options.pages ?? 'src/pages')
      overrides = overridesOf(options.components ?? {}, config.root)
      // A copied part whose theme part changed since (#915·6): said, not an error; the copy still builds
      // Once per run: each environment's config comes through here
      for (const warning of staleCopies(overrides, config.root)) warned.has(warning) || (warned.add(warning), config.logger.warn(warning))
      const list = join(config.root, 'versions.json')
      if (options.versions && existsSync(list)) versionsFile = JSON.parse(readFileSync(list, 'utf8'))
    },
    /**
     * @param {string} id
     * @param {string} [importer]
     */
    resolveId(id, importer) {
      if (id === ID) return '\0' + ID
      if (id === VERSIONS_ID) return '\0' + VERSIONS_ID
      // An import of a part the site replaced (the layout's ./parts/x.tscl, the header's ./mega-menu.tscl, an ejected
      // header's @clarusjs/theme-docs/parts/mega-menu.tscl): the site's file, unless it is that file's own import of
      // the part (a replacement wrapping the theme's). The query (?render: the layout rendered in the browser) stays
      // on the site's file.
      const pkg = /^@clarusjs\/theme-docs\/parts\/([\w.-]+\.tscl)(?:\?|$)/.exec(id)
      if (overrides.size && importer && (pkg || /^\.\.?\//.test(id))) {
        const [path, query] = id.split('?', 2)
        const from = importer.replace(/\?.*$/, '')
        const file = overrides.get(real(pkg ? join(PARTS_DIR, /** @type {string} */ (pkg[1])) : resolve(dirname(from), /** @type {string} */ (path))))
        if (file && real(file) !== real(from)) return query === undefined ? file : `${file}?${query}`
      }
      return undefined
    },
    /** @param {string} id */
    load(id) {
      if (id === '\0' + VERSIONS_ID) {
        const v = options.versions
        // The served versions only (versions.js plan(): retired by hand, by lines, minors or keep aren't)
        const served = new Set(plan(versionsFile).served)
        const archived = (versionsFile.versions ?? []).filter((a) => served.has(a.version)).map(({ version, tag }) => ({ version, tag }))
        const data = v && { current: v.current, archived, links: v.links ?? [], ...(v.menu !== undefined && { menu: v.menu }), ...(v.all && { all: v.all }) }
        return `export default ${JSON.stringify(data ?? null)}\n`
      }
      return id === '\0' + ID ? `export default ${JSON.stringify(readPages(dir))}\n` : undefined
    },
    // After clarusjs has prerendered the site: the search index, from the built pages.
    buildApp: {
      order: 'post',
      /** @param {any} builder */
      async handler(builder) {
        const out = resolve(builder.config.root, builder.environments.client.config.build.outDir)
        if (options.llms) {
          const base = builder.config.base.replace(/\/$/, '')
          // A template page's text: its built page, as the search index reads it.
          /** @param {string} href */
          const textOf = (href) => {
            const file = join(out, href === '/' ? 'index.html' : href.slice(1) + '/index.html')
            let html = ''
            try { html = readFileSync(file, 'utf8') } catch { return '' }
            return sectionsOf(html, base + href).map((x) => [x.h, x.t].filter(Boolean).join('\n\n')).join('\n\n')
          }
          writeFileSync(join(out, 'llms.txt'), llmsTxt(dir, options.llms))
          writeFileSync(join(out, 'llms-full.txt'), llmsFull(dir, options.llms, textOf))
        }
        if (options.search === false) return
        const base = builder.config.base.replace(/\/$/, '')
        /** @type {import('./search.js').Section[]} */
        const sections = []
        for (const [file, url] of pageFiles(readdirSync(out, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/')), base))
          sections.push(...sectionsOf(readFileSync(join(out, file), 'utf8'), url))
        rmSync(join(out, 'search'), { recursive: true, force: true })
        mkdirSync(join(out, 'search'), { recursive: true })
        for (const [name, json] of buildIndex(sections)) writeFileSync(join(out, 'search', name), json)
      },
    },
    // A page added, removed or edited in dev: the sidebar is read again.
    /** @param {any} server */
    configureServer(server) {
      server.watcher.on('all', (/** @type {string} */ _event, /** @type {string} */ file) => {
        if (!file.startsWith(dir) || !/\.(md|tscl)$/.test(file)) return
        for (const env of Object.values(server.environments)) {
          const mod = env.moduleGraph.getModuleById('\0' + ID)
          if (mod) env.reloadModule(mod)
        }
      })
    },
  }
}

/**
 * Every page under `dir` with its source `file`, its last commit time (`updated`, from one `git log`) and its sidebar
 * entry: frontmatter `title` (else the first `# ` heading, or a .tscl page's `[title]="'…'"`, else the file name),
 * `group` (else the subfolder inside its section), `order`. `hidden` (not in the sidebar): `sidebar: false`, a .tscl page's
 * `<meta name="robots" content="noindex">` (or `none`), and
 * dynamic routes (`[step]`). Files or folders starting with `_` aren't pages.
 * @param {string} dir
 * @returns {import('./nav.ts').PageInfo[]}
 */
export function readPages(dir) {
  /** @type {string[]} */
  let files
  try {
    files = readdirSync(dir, { recursive: true, encoding: 'utf8' })
  } catch {
    return []
  }
  const dates = gitDates(dir, '.')
  /** @type {import('./nav.ts').PageInfo[]} */
  const pages = []
  for (const file of files.map((f) => f.replaceAll('\\', '/')).sort()) {
    const m = /^(.+)\.(md|tscl)$/.exec(file)
    // not pages: _partials, and a folder's +layout or +error (#916)
    // _ hides a file or folder; + names a file the router treats specially (+layout, +error), never a folder (#916 review)
    if (!m || m[1].split('/').some((part) => part.startsWith('_')) || /(^|\/)\+[^/]*$/.test(m[1])) continue
    const text = readFileSync(join(dir, file), 'utf8')
    const data = m[2] === 'md' ? frontmatter(text) : {}
    const parts = m[1].split('/')
    const href = ('/' + m[1]).replace(/\/index$/, '') || '/'
    /** @type {import('./nav.ts').PageInfo} */
    const page = { href, title: data.title ?? h1Of(text) ?? /\[title\]="'([^']*)'"/.exec(text)?.[1] ?? words(parts.at(-1) ?? ''), file }
    const group = data.group ?? (parts.length > 2 ? words(parts[1]) : undefined)
    if (group) page.group = group
    if (data.order !== undefined && Number.isFinite(Number(data.order))) page.order = Number(data.order)
    if (typeof data.badge === 'string' && data.badge) page.badge = data.badge
    if (data.minutes !== undefined && Number(data.minutes) > 0) page.minutes = Number(data.minutes)
    // A lesson: the XP it can earn, as progress.ts counts it (a step 10, the lesson 50, a quiz right 20).
    if (String(data.steps) === 'true') {
      const body = text.replace(/^```[\s\S]*?^```/gm, '') // not the headings inside code samples
      page.xp = 50 + 10 * (body.match(/^## /gm)?.length ?? 0) + 20 * (body.match(/^:::+ *quiz\b/gm)?.length ?? 0)
    }
    const updated = dates.get(resolve(dir, file))
    if (updated !== undefined) page.updated = updated
    // Not in the sidebar: asked not to be, a dynamic route, or a .tscl page kept out of search engines (noindex or none, not in a comment; a Markdown page says sidebar: false).
    // A Markdown page with layout: false too (#915·11): it has no header or sidebar, so a link to it would strand the reader.
    const noindex = m[2] === 'tscl' && unindexed(text.replace(/\{\{--[\s\S]*?--\}\}/g, ''))
    if (data.sidebar === 'false' || data.layout === 'false' || noindex || parts.some((part) => part.startsWith('['))) page.hidden = true
    pages.push(page)
  }
  return pages
}

/**
 * A Markdown text's lines outside fenced code, as CommonMark reads fences (#2033 review): three or more backticks
 * (no backtick in the info string) or tildes, indented at most three spaces; closed by the same character, at least
 * as many, with nothing after; an unclosed one runs to the end.
 * @param {string} text
 * @returns {string[]}
 */
const outsideFences = (text) => {
  /** @type {string[]} */
  const out = []
  /** @type {string | undefined} */
  let fence
  for (const l of text.split('\n')) {
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(l)?.[1]
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = undefined
      continue
    }
    const open = /^ {0,3}(?:(`{3,})[^`]*|(~{3,}).*)$/.exec(l)
    if (open) fence = open[1] ?? open[2]
    else out.push(l)
  }
  return out
}

/**
 * A Markdown page's first `# ` heading as plain text (#2033): not a line in a fenced code block or the frontmatter (a
 * comment there), without its attributes (`{#id}`, `{.wide since=1.0}`), closing #s or inline Markdown.
 * @param {string} text
 * @returns {string | undefined}
 */
const h1Of = (text) => {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '')
  const line = outsideFences(body).map((l) => /^# (.+?)\r?$/.exec(l)?.[1]).find((h) => h !== undefined)
  if (line === undefined) return undefined
  const heading = line.replace(/(?<!\{)\s*\{(?:[#.]|[\w-]+=)[^{}]*\}\s*$/, '').replace(/\s+#+\s*$/, '')
  /** @param {string} md Markdown outside code spans, as its text */
  const inline = (md) => md.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/~~(.+?)~~/g, '$1')
    .replace(/(?<![\w\\])([*_])(.+?)\1(?!\w)/g, '$2').replace(/\\([!-/:-@[-`{-~])/g, '$1')
  // Code spans as written; the rest as text
  let out = '', at = 0
  for (const m of heading.matchAll(/(`+)(.+?)\1/g)) { out += inline(heading.slice(at, m.index)) + m[2].trim(); at = m.index + m[0].length }
  return (out + inline(heading.slice(at))).trim() || undefined
}

/**
 * Whether a page asks search engines not to index it, as the sitemap reads it (#2034): a robots meta whose content
 * has noindex or none, its attributes in any order, quoted or not; one in an HTML comment doesn't count (#1957).
 * @param {string} html
 */
const unindexed = (html) => [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<meta\b[^>]*>/gi)].some(([tag]) =>
  metaAttr(tag, 'name')?.toLowerCase() === 'robots' && /\b(noindex|none)\b/i.test(metaAttr(tag, 'content') ?? ''))
/** @param {string} tag @param {string} name @returns {string | undefined} */
const metaAttr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? m[1] ?? m[2] ?? m[3] : undefined }

const BLOCK = /^<\/?(p|div|li|ul|ol|h\d|br|tr|td|th|table|pre|blockquote|section|aside|details|summary|dl|dt|dd|figure|figcaption|hr)\b/i
// Named character references (#2032): HTML 4's set, the names pages write (&mdash; &rarr; &eacute;…), and &apos;.
// ponytail: HTML has 2,231 names; the rest are left as written. A table of all of them would be ~30 KB in a package
// with no dependencies; widen this list when a page needs one.
const LATIN1 = 'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'
const GREEK = 'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho - Sigma Tau Upsilon Phi Chi Psi Omega'
const OTHERS = 'quot:22 amp:26 apos:27 lt:3c gt:3e OElig:152 oelig:153 Scaron:160 scaron:161 Yuml:178 fnof:192 circ:2c6 tilde:2dc thetasym:3d1 upsih:3d2 piv:3d6 ' +
  'ensp:2002 emsp:2003 thinsp:2009 zwnj:200c zwj:200d lrm:200e rlm:200f ndash:2013 mdash:2014 lsquo:2018 rsquo:2019 sbquo:201a ldquo:201c rdquo:201d bdquo:201e ' +
  'dagger:2020 Dagger:2021 bull:2022 hellip:2026 permil:2030 prime:2032 Prime:2033 lsaquo:2039 rsaquo:203a oline:203e frasl:2044 euro:20ac image:2111 weierp:2118 ' +
  'real:211c trade:2122 alefsym:2135 larr:2190 uarr:2191 rarr:2192 darr:2193 harr:2194 crarr:21b5 lArr:21d0 uArr:21d1 rArr:21d2 dArr:21d3 hArr:21d4 forall:2200 ' +
  'part:2202 exist:2203 empty:2205 nabla:2207 isin:2208 notin:2209 ni:220b prod:220f sum:2211 minus:2212 lowast:2217 radic:221a prop:221d infin:221e ang:2220 ' +
  'and:2227 or:2228 cap:2229 cup:222a int:222b there4:2234 sim:223c cong:2245 asymp:2248 ne:2260 equiv:2261 le:2264 ge:2265 sub:2282 sup:2283 nsub:2284 ' +
  'sube:2286 supe:2287 oplus:2295 otimes:2297 perp:22a5 sdot:22c5 lceil:2308 rceil:2309 lfloor:230a rfloor:230b lang:27e8 rang:27e9 loz:25ca spades:2660 ' +
  'clubs:2663 hearts:2665 diams:2666'
/** @type {Map<string, string>} */
const ENTITIES = new Map([
  ...LATIN1.split(' ').map((n, i) => /** @type {[string, string]} */ ([n, String.fromCharCode(0xa0 + i)])),
  ...GREEK.split(' ').flatMap((n, i) => n === '-' ? [] : /** @type {[string, string][]} */ ([[n, String.fromCharCode(0x391 + i)], [n.toLowerCase(), String.fromCharCode(0x3b1 + i)]])),
  ['sigmaf', 'ς'],
  ...OTHERS.split(' ').map((e) => { const [n, hex] = e.split(':'); return /** @type {[string, string]} */ ([n, String.fromCodePoint(parseInt(/** @type {string} */ (hex), 16))]) }),
])

/**
 * Character references decoded (#2032): the named ones above (&AMP; as &amp;), numeric ones in range; one past
 * U+10FFFF, a surrogate or NUL is U+FFFD, as a browser reads it. Unknown names are left as written.
 * @param {string} text
 */
const decode = (text) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (all, e) => {
  if (e[0] !== '#') return ENTITIES.get(e) ?? (/^(amp|lt|gt|quot)$/i.test(e) ? ENTITIES.get(e.toLowerCase()) : undefined) ?? all
  const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
  return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '\uFFFD' : String.fromCodePoint(code)
})

/** @param {string} html */
const plain = (html) => decode(html.replace(/<[^>]*>/g, (tag) => (BLOCK.test(tag) ? ' ' : ''))).replace(/\s+/g, ' ').trim()

/**
 * An element (its tag, through its closing tag) whose class attribute has `name` as a whole token.
 * @param {string} tag
 * @param {string} name
 */
const withClass = (tag, name) => new RegExp(`<${tag}\\b[^>]*\\bclass="(?:[^"]*\\s)?${name}(?:\\s[^"]*)?"[^>]*>[\\s\\S]*?<\\/${tag}>`)

/**
 * A built page's search sections: its main content (main#td_content, or main#content in a layout of your own, without the theme's crumb, inline contents and
 * footer) split at each h1-h3 with an id. None for pages without one, noindex pages and pages with
 * data-search="false" in their content.
 * ponytail: regular expressions over our own prerendered HTML, not an HTML parser; enough for what the theme emits.
 * @param {string} html
 * @param {string} url
 * @returns {import('./search.js').Section[]}
 */
export function sectionsOf(html, url) {
  if (unindexed(html)) return []
  const main = /<main\b[^>]*\sid="(?:td_)?content"[^>]*>([\s\S]*)<\/main>/i.exec(html)?.[1]
  if (main === undefined || /\bdata-search="false"/.test(main)) return []
  const body = main.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, '')
    // By whole class token: the layout's parts carry their scope class too (class="td-page-footer cl-c-…"), and a class
    // that only starts the same (crumb-note) isn't one of them.
    .replace(withClass('p', 'td-crumb'), '')
    .replace(withClass('details', 'td-toc-inline'), '')
    .replace(withClass('footer', 'td-page-footer'), '')
    .replace(/<a class="header-anchor"[\s\S]*?<\/a>/g, '')
  const parts = body.split(/(<h[1-3]\b[^>]*\bid="[^"]*"[^>]*>[\s\S]*?<\/h[1-3]>)/i)
  const page = plain(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(body)?.[1] ?? /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '')
  /** @type {import('./search.js').Section[]} */
  const sections = []
  if (plain(parts[0])) sections.push({ u: url, p: page, h: page, t: plain(parts[0]) })
  for (let i = 1; i < parts.length; i += 2) {
    const [, level, id] = /** @type {RegExpExecArray} */ (/<h([1-3])\b[^>]*\bid="([^"]*)"/i.exec(parts[i]))
    const u = level === '1' ? url : `${url}#${id}`, h = plain(parts[i]), t = plain(parts[i + 1] ?? '')
    // One result per address (#2036): text before the h1 (an eyebrow), or a second h1, joins the result already there
    const at = sections.find((s) => s.u === u)
    // The h1 names the intro's result; a later h1's heading stays searchable in its text (#2036 review)
    if (at) Object.assign(at, i === 1 ? { h, t: [at.t, t].filter(Boolean).join(' ') } : { t: [at.t, h, t].filter(Boolean).join(' ') })
    else sections.push({ u, p: page, h, t })
  }
  return sections
}

/** @param {string} t at most 240 characters: whole ones (#2036), never half an emoji's surrogate pair */
const cut = (t) => { const chars = [...t]; return chars.length > 240 ? chars.slice(0, 239).join('') + '…' : t }

/**
 * The built pages to index, each with its URL, sorted (#1984): HTML files but fragments and the 404 page, and a page once
 * even though the build writes it twice (`<path>/index.html` and its `<path>.html` copy, for hosts serving the URL
 * without a slash).
 * @param {string[]} files paths in the client output, with /
 * @param {string} base the site's base path, without a trailing slash ('' at the root)
 * @returns {[file: string, url: string][]}
 */
export function pageFiles(files, base) {
  const all = new Set(files)
  return files
    // A flat copy (x.html beside x/index.html) is left out; an index.html never is: it's a page's own file, not a copy
    // (/ beside a page named /index, /guide beside /guide/index)
    .filter((f) => f.endsWith('.html') && !f.endsWith('.frag.html') && !/^404(\/index)?\.html$/.test(f) && (/(^|\/)index\.html$/.test(f) || !all.has(f.replace(/\.html$/, '/index.html'))))
    .sort()
    .map((f) => [f, base + ('/' + f.replace(/\.html$/, '')).replace(/\/index$/, '') || '/'])
}

/**
 * The index files for some sections (name to JSON): words sharded by their first two letters, sections in chunks
 * of CHUNK, their text cut to 240 characters (the words are indexed in full).
 * @param {import('./search.js').Section[]} sections
 * @returns {Map<string, string>}
 */
export function buildIndex(sections) {
  /** @type {Map<string, Record<string, number[]>>} */
  const shards = new Map()
  for (const [id, section] of sections.entries()) {
    /** @type {Map<string, number>} */
    const weights = new Map()
    /** @type {Map<string, number>} */
    const uses = new Map()
    for (const word of terms(section.t)) uses.set(word, (uses.get(word) ?? 0) + 1)
    // In the text a word counts at most 3 times: a long page repeating it doesn't outrank a heading.
    for (const [word, n] of uses) weights.set(word, Math.min(n, 3))
    for (const word of terms(section.h)) weights.set(word, (weights.get(word) ?? 0) + 10)
    // A word in the page's title ranks every section of the page (#914·13)
    for (const word of new Set(terms(section.p))) weights.set(word, (weights.get(word) ?? 0) + 5)
    for (const [word, weight] of weights) {
      // No prototype: words like constructor and __proto__ are terms like any other.
      const shard = shards.get(termFile(word)) ?? shards.set(termFile(word), Object.create(null)).get(termFile(word))
      ;(/** @type {Record<string, number[]>} */ (shard)[word] ??= []).push(id, weight)
    }
  }
  /** @type {Map<string, string>} */
  const files = new Map([...shards].map(([name, terms]) => [name, JSON.stringify(terms)]))
  for (let n = 0; n * CHUNK < sections.length; n++) {
    const chunk = sections.slice(n * CHUNK, (n + 1) * CHUNK).map((s) => ({ ...s, t: cut(s.t) }))
    files.set(`s-${n}.json`, JSON.stringify(chunk))
  }
  return files
}

// ponytail: flat `key: value` lines only (all the sidebar needs); the page itself is compiled with a real YAML parser.
/** @param {string} text @returns {Record<string, string>} */
function frontmatter(text) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
  /** @type {Record<string, string>} */
  const data = {}
  for (const line of block.split(/\r?\n/)) {
    const m = /^(\w+):\s*(.*?)\s*$/.exec(line)
    if (!m) continue
    // A quoted value ends at its closing quote; otherwise a ` #` starts a comment.
    const double = /^"((?:[^"\\]|\\.)*)"/.exec(m[2])
    const single = /^'((?:[^']|'')*)'/.exec(m[2])
    if (double) {
      try { data[m[1]] = JSON.parse(double[0]) } catch { data[m[1]] = double[1] }
    } else if (single) data[m[1]] = single[1].replaceAll("''", "'")
    else data[m[1]] = m[2].replace(/\s+#.*$/, '')
  }
  return data
}

/** @param {string} name */
const words = (name) => name.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

/**
 * The pages llms.txt lists, with their descriptions: those in the sidebar (not hidden, not dynamic, not 404/500), in
 * groups ordered by their lowest page `order` (pages without a group last, as "Other pages").
 * @param {string} dir
 */
function llmsPages(dir) {
  const pages = readPages(dir).filter((p) => !p.hidden && p.href !== '/404' && p.href !== '/500')
  /** @type {Map<string, (import('./nav.ts').PageInfo & { description?: string; text: string })[]>} */
  const groups = new Map()
  for (const p of pages) {
    const text = readFileSync(join(dir, /** @type {string} */ (p.file)), 'utf8')
    const description = /\.md$/.test(p.file ?? '') ? frontmatter(text).description : undefined
    const key = p.group ?? ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)?.push({ ...p, ...(description ? { description } : {}), text })
  }
  const rank = (/** @type {string} */ key) => (key === '' ? Infinity : Math.min(...(groups.get(key) ?? []).map((p) => p.order ?? Infinity)))
  return [...groups.keys()].sort((a, b) => rank(a) - rank(b)).map((key) => ({
    title: key || 'Other pages',
    pages: (groups.get(key) ?? []).sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.title.localeCompare(b.title)),
  }))
}

/** @param {LlmsOptions} o */
const llmsHead = (o) => `# ${o.title}\n${o.summary ? `\n> ${o.summary}\n` : ''}`
/** @param {LlmsOptions} o @param {string} href */
const llmsUrl = (o, href) => (o.site ? o.site.replace(/\/$/, '') : '') + href

/**
 * llms.txt (llmstxt.org): the site's title and summary, then each sidebar group's pages as links with their
 * descriptions.
 * @param {string} dir the pages folder
 * @param {LlmsOptions} options
 * @returns {string}
 */
export function llmsTxt(dir, options) {
  const sections = llmsPages(dir).map(({ title, pages }) =>
    `## ${title}\n\n${pages.map((p) => `- [${p.title}](${llmsUrl(options, p.href)})${p.description ? `: ${p.description}` : ''}`).join('\n')}\n`)
  return [llmsHead(options), ...sections].join('\n')
}

/**
 * A line that is one HTML paragraph (a page's `<p class="td-lead">`), as Markdown: code, bold, emphasis and links kept,
 * other tags dropped, entities decoded. Other lines, and code samples, as they are.
 * @param {string} md
 */
const htmlParagraphs = (md) => {
  // As CommonMark reads fences: up to three spaces in, three or more of one marker; closed by at least as many of the
  // same marker, alone on its line (#916 review). An unclosed fence runs to the end.
  const out = []
  let text = []
  /** @type {{ char: string, length: number } | null} */
  let fence = null
  for (const line of md.split('\n')) {
    if (fence) {
      out.push(line)
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null
      continue
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (open && !(open[1][0] === '`' && line.slice(open[0].length).includes('`'))) {
      if (text.length) out.push(paragraphs(text.join('\n')))
      out.push(line)
      text = []
      fence = { char: open[1][0], length: open[1].length }
    } else text.push(line)
  }
  if (text.length) out.push(paragraphs(text.join('\n')))
  return out.join('\n')
}
/** @param {string} md */
const paragraphs = (md) =>
  md.replace(/^<p\b[^>]*>([\s\S]*?)<\/p>$/gm, (_, inner) => {
    // Code spans as they read (#2032 review): decoded first, so a &#96; counts when choosing the delimiter, then kept
    // aside (by number, in private-use characters) from the tag removal and decoding of the text around them
    /** @type {string[]} */
    const spans = []
    const text = /** @type {string} */ (inner)
      .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/g, (_, html) => {
        const code = decode(html)
        // A delimiter longer than any run of backticks inside, padded where the code starts or ends with one (#916 review)
        const ticks = '`'.repeat(Math.max(0, ...(code.match(/`+/g) ?? []).map((/** @type {string} */ run) => run.length)) + 1)
        const pad = /^`|`$/.test(code) ? ' ' : ''
        spans.push(ticks + pad + code + pad + ticks)
        return `\uE000${spans.length - 1}\uE001`
      })
      .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/g, '**$2**')
      .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/g, '*$2*')
      .replace(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, '[$2]($1)')
      .replace(/<[^>]+>/g, '')
    return decode(text).replace(/\uE000(\d+)\uE001/g, (_, n) => /** @type {string} */ (spans[Number(n)]))
  })

/**
 * llms-full.txt: the same pages' text, one after another. A Markdown page is its Markdown (no frontmatter, no leading
 * component import lines); a template page is what `textOf(href)` gives (its built page's text).
 * @param {string} dir the pages folder
 * @param {LlmsOptions} options
 * @param {(href: string) => string} textOf
 * @returns {string}
 */
export function llmsFull(dir, options, textOf) {
  const parts = [llmsHead(options)]
  for (const { pages } of llmsPages(dir)) {
    for (const p of pages) {
      const body = /\.md$/.test(p.file ?? '')
        ? htmlParagraphs(p.text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').replace(/^(?:[ \t]*(?:@import\b[^\n]*)?\r?\n)+/, '')).trim()
        : textOf(p.href).trim()
      parts.push(`---\n\nSource: ${llmsUrl(options, p.href)}\n\n${body}\n`)
    }
  }
  return parts.join('\n')
}

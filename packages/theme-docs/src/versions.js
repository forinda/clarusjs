// Versioned docs: each released line's docs kept at <base>v<version>/, built from its release tag and frozen. This
// file is the part with no I/O: the settings, which versions to archive, how an archived page is marked, and the
// navigation guards. versions-cli.js builds and fetches the archives; vite.js lists them for the version menu.
// @see https://clarusjs.com/docs-sites/versioned-docs

/**
 * @typedef {object} Archived
 * @property {string} version as shown and in the URL (/v0.19/): '0.19' before 1.0, '1' from it
 * @property {string} tag the release tag it's built from
 * @property {boolean} [retired] taken down: not served or listed; its URLs redirect to the latest docs
 * @property {string} [build] its own build command (a release built by another tool), instead of the file's `build`
 * @property {string} [out] its own built site, from the site's folder, instead of the file's `out`
 */
/**
 * @typedef {object} VersionsFile versions.json, next to the site's Vite config
 * @property {string} [tag] how releases are tagged, with {version}: 'v{version}' (the default), 'mylib@{version}'
 * @property {string} [from] the first release to archive ('0.19.0'): docs older than it may not build under a base
 * @property {'auto' | 'major' | 'minor'} [lines] how releases group into versions: 'auto' (the default) by minor before
 *   1.0 and by major from it; 'major' or 'minor' always
 * @property {number} [minors] by major: the newest major's latest minors are versions of their own too (2.4, 2.3 while
 *   2.5 is live); they give way to the major's archive once the next major is out
 * @property {number} [keep] serve at most this many archived versions, newest first; older ones are retired
 * @property {string} [latest] the newest release, written by snapshot: deploys apply the rules above without git tags
 * @property {string} [download] where archives are, with {tag} and {asset}; default: the repository's GitHub releases
 * @property {string} [name] the project's name, for the banner ("the docs for <name> 0.19")
 * @property {string} [out] the built site, from the site's folder (default dist/client)
 * @property {string} [install] the install command (default: from the lockfile)
 * @property {string} [build] the build command; every {base} is the version's base path (default: from the lockfile)
 * @property {Archived[]} [versions] the archived versions, newest first
 */
/** @typedef {Required<Pick<VersionsFile, 'tag' | 'out'>> & VersionsFile & { repository?: string }} Settings */

/**
 * The settings with their defaults; `repository` (package.json's) for the default download address.
 * @param {VersionsFile} file
 * @param {string} [repository]
 * @returns {Settings}
 */
export function settingsOf(file, repository) {
  return { tag: 'v{version}', out: 'dist/client', ...file, repository }
}

/** The archive's file name. @param {string} version */
export const assetName = (version) => `docs-v${version}.tar.gz`

/**
 * Where an archive downloads from.
 * @param {Settings} s
 * @param {Archived} entry
 */
export function downloadUrl(s, entry) {
  let pattern = s.download
  if (!pattern) {
    // https://github.com/o/r(.git), git+https…, git@github.com:o/r.git, github:o/r; dots are allowed in names
    const repo = /github(?:\.com[/:]|:)([^/\s]+\/[^/\s#]+?)(?:\.git)?(?:[/#]|$)/.exec(s.repository ?? '')?.[1]
    if (!repo) throw new Error('versions.json: set "download" (with {tag} and {asset}); no GitHub repository in package.json to default to')
    pattern = `https://github.com/${repo}/releases/download/{tag}/{asset}`
  }
  return pattern.replace('{tag}', encodeURIComponent(entry.tag)).replace('{asset}', assetName(entry.version))
}

/**
 * The line (archived version) a release belongs to: by `lines`, and the newest major's minors with `minors`.
 * @param {string} v '2.3.1'
 * @param {Partial<Settings>} [s]
 * @param {number} [newestMajor]
 */
export function lineOf(v, s = {}, newestMajor) {
  const [major, minor] = /** @type {[string, string]} */ (v.split('.'))
  const lines = s.lines ?? 'auto'
  if (lines === 'minor' || (lines === 'auto' && major === '0')) return `${major}.${minor}`
  return s.minors && Number(major) === newestMajor ? `${major}.${minor}` : major
}

/** A 1.0+ minor line under major grouping (`minors`), as opposed to a major or a 0.x minor. @param {string} line @param {Partial<Settings>} s */
const isMinorOfMajor = (line, s) => (s.lines ?? 'auto') !== 'minor' && line.includes('.') && !line.startsWith('0.')

/** @param {number[]} a @param {number[]} b */
const cmp = (a, b) => (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0) || (a[2] ?? 0) - (b[2] ?? 0)

/**
 * The versions to archive that aren't listed yet, newest first: the latest patch of each line from `from`, except the
 * newest release's line (the live docs).
 * @param {string[]} tags the repository's tags
 * @param {Settings} s
 * @param {Archived[]} listed
 * @returns {Archived[]}
 */
export function toArchive(tags, s, listed) {
  const releases = releasesOf(tags, s)
  const newest = newestOf(tags, s)
  const from = (s.from ?? '0.0.0').split('.').map(Number)
  /** @type {Map<string, { tag: string, v: number[] }>} */
  const latest = new Map()
  for (const { tag, v } of releases) {
    if (cmp(v, from) < 0) continue
    const line = lineOf(v.join('.'), s, newest[0])
    const seen = latest.get(line)
    if (!seen || cmp(v, seen.v) > 0) latest.set(line, { tag, v })
  }
  latest.delete(lineOf(newest.join('.'), s, newest[0]))
  // The newest major's minors: only its latest `minors` (older ones would be retired at once)
  const minors = [...latest].filter(([line]) => isMinorOfMajor(line, s)).sort(([, a], [, b]) => cmp(b.v, a.v))
  for (const [line] of minors.slice(s.minors ?? 0)) latest.delete(line)
  const skip = new Set(listed.map((a) => a.version))
  return [...latest]
    .filter(([line]) => !skip.has(line))
    .sort(([, a], [, b]) => cmp(b.v, a.v))
    .map(([version, { tag }]) => ({ version, tag }))
}

/** The releases among `tags` (by the `tag` pattern; no prereleases). @param {string[]} tags @param {Settings} s */
function releasesOf(tags, s) {
  const [before = '', after = ''] = s.tag.split('{version}')
  return tags.flatMap((tag) => {
    if (!tag.startsWith(before) || !tag.endsWith(after)) return []
    const version = tag.slice(before.length, tag.length - after.length)
    return /^\d+\.\d+\.\d+$/.test(version) ? [{ tag, v: version.split('.').map(Number) }] : []
  })
}

/** The newest release's version numbers ([] without any). @param {string[]} tags @param {Settings} s */
export function newestOf(tags, s) {
  /** @type {number[]} */
  let newest = []
  for (const { v } of releasesOf(tags, s)) if (cmp(v, newest) > 0) newest = v
  return newest
}

/**
 * What a deploy serves, from versions.json alone: the archived versions listed, less those retired by hand, minors
 * past `minors` (or of an older major than `latest`'s), and those past `keep`. A retired minor whose major is served
 * redirects there (/v2.3/x → /v2/x); others to the latest docs (`to` '').
 * @param {VersionsFile} file
 * @returns {{ served: string[], retired: { version: string, to: string }[] }}
 */
export function plan(file) {
  const s = settingsOf(file)
  const newestMajor = file.latest ? Number(file.latest.split('.')[0]) : undefined
  /** @type {string[]} */ const served = []
  /** @type {Archived[]} */ const retired = []
  let minors = 0
  for (const a of file.versions ?? []) {
    let ok = !a.retired
    if (ok && newestMajor !== undefined && isMinorOfMajor(a.version, s)) {
      ok = Number(a.version.split('.')[0]) === newestMajor && ++minors <= (s.minors ?? 0)
    }
    if (ok && s.keep !== undefined && served.length >= s.keep) ok = false
    if (ok) served.push(a.version)
    else retired.push(a)
  }
  return {
    served,
    retired: retired.map((a) => {
      const major = /** @type {string} */ (a.version.split('.')[0])
      return { version: a.version, to: a.version.includes('.') && served.includes(major) ? major : '' }
    }),
  }
}

// Each version is its own build with its own runtime: a navigation between two must load the page, not swap it in.
// clarusjs takes over same-origin navigations (the Navigation API's navigate event); a listener registered before it,
// by an inline script in <head> (module scripts run after), stops the event reaching it for these.
// ponytail: relies on listener order; a framework opt-out (a navigation scope) would replace it.
/** @param {string} leaves the condition, on `p` (the destination's path) and `v(path)` (its version segment, or '') */
const guard = (leaves) =>
  `window.navigation&&navigation.addEventListener('navigate',function(e){var p=new URL(e.destination.url).pathname;` +
  String.raw`var v=function(x){var r=/\/(v\d+(?:\.\d+)?)(?:\/|$)/.exec(x);return r?r[1]:''};` +
  `if(${leaves})e.stopImmediatePropagation()})`

/** An archived version's pages: navigations leaving its prefix (/v0.19/, under the base) load the page. @param {string} prefix */
export const archivedGuard = (prefix) => guard(`p.indexOf(${JSON.stringify(prefix)})!==0`)

/**
 * Every page the theme renders (the live docs, and archives built with it): a navigation into another version (a
 * /v0.19/ or /v1 segment, under any base) loads the page; within the same version it swaps as usual. A page of the
 * site's own with such a segment would load instead of swap: slower, never wrong.
 */
export const LATEST_GUARD = guard('v(p)!==v(location.pathname)')

const BANNER = 'old-version-banner'
// Inline, so it doesn't depend on the archived site's stylesheet; its colour tokens when it has them
const STYLE =
  'padding:8px 16px;text-align:center;font-size:14px;background:var(--surface,#f4f4f5);color:var(--fg,#18181b);' +
  'border-bottom:1px solid var(--rule,#d4d4d8)'

/**
 * An archived page's HTML, marked: a banner after `<body…>` saying which version it is, with a link to the same page in
 * the latest docs; in a full document, the navigation guard first in <head>, its canonical link pointed at the latest
 * page, and noindex. Insertions only: built under its own base, its links already stay inside it.
 * @param {string} html
 * @param {{ version: string, path: string, base: string, name?: string }} o the page's path without the base
 */
export function markSnapshot(html, { version, path, base, name }) {
  if (html.includes(`class="${BANNER}"`)) return html
  const latest = base.replace(/\/$/, '') + path || '/'
  const banner =
    `<div class="${BANNER}" role="note" style="${STYLE}">You're reading the docs for ${name ?? 'version'} ${version}. ` +
    // target: another generator's client router (VitePress's) takes over same-origin clicks but leaves these alone
    `<a href="${latest}" target="_self">Same page in the latest docs</a></div>`
  let out = html.replace(/<body\b[^>]*>/, (tag) => tag + banner)
  if (!/<\/head>/.test(out)) return out
  out = out.replace(/<head\b[^>]*>/, (tag) => `${tag}<script>${archivedGuard(`${base}v${version}/`)}</script>`)
  // Another generator's .html and /index.html paths become the latest docs' clean URL
  out = out.replace(/<link rel="canonical" href="([^"]*)">/, (_, href) => {
    const url = href.replace(`${base}v${version}/`, base).replace(/\/index\.html$/, '/').replace(/\.html$/, '')
    return `<link rel="canonical" href="${url.replace(/\/$/, path === '/' ? '/' : '')}">`
  })
  // Replaces a robots meta of its own (index, follow), rather than adding a second; text in scripts and comments is kept
  out = out.replace(/<script\b[\s\S]*?<\/script>|<!--[\s\S]*?-->|<meta\b[^>]*\bname=["']?robots\b["']?[^>]*>/gi, (m) =>
    /^<m/i.test(m) ? '' : m,
  )
  return out.replace('</head>', '<meta name="robots" content="noindex"></head>')
}

/**
 * An archived page's banner link, kept to a page the latest docs have (#1750): the same page, else their home, for a
 * page removed since that version. Its other links are left as they are.
 * @param {string} html
 * @param {string} base the site's base ('/')
 * @param {Set<string>} live the latest docs' paths, as archivePaths gives them
 */
export function linkLatest(html, base, live) {
  return html.replace(new RegExp(`(<div class="${BANNER}"[^>]*>[^<]*<a href=")([^"]*)`), (all, start, href) => {
    const path = href.startsWith(base) ? '/' + href.slice(base.length) : href
    let named = path.replace(/(.)\/$/, '$1')
    try { named = decodeURI(named) } catch {}
    return live.has(named) ? all : start + base
  })
}

/**
 * Each version menu in a page, as [start, end] offsets: the header's popover (<span id="version-menu">, td_version-menu from 0.20.1) and the
 * drawer's <details class="version-menu"> (td-version-menu from 0.36), and the "All versions" page's
 * <table class="version-list">, with what's nested inside them.
 * @param {string} html
 * @returns {[number, number][]}
 */
function versionMenus(html) {
  /** @type {[number, number][]} */
  const found = []
  const opener = /<(span)\b[^>]*\sid="(?:td_)?version-menu"[^>]*>|<(details)\b[^>]*\sclass="(?:td-)?version-menu\b[^"]*"[^>]*>|<(table)\b[^>]*\sclass="version-list\b[^"]*"[^>]*>/g
  for (let m; (m = opener.exec(html));) {
    const tag = m[1] ?? m[2] ?? m[3]
    const tags = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g')
    tags.lastIndex = opener.lastIndex
    let depth = 1
    for (let t; depth && (t = tags.exec(html));) depth += t[1] ? -1 : 1
    const end = depth ? html.length : tags.lastIndex
    found.push([m.index, end])
    opener.lastIndex = end
  }
  return found
}

/**
 * An archived page's version menu links to the other versions, out of its own base: built under /v0.37/, the menu's
 * /v0.35/x came out /v0.37/v0.35/x, a 404. Only inside the menus and only to versions versions.json lists: a link of
 * the archive's own to a folder named like a version (v2/) is left alone (#1804 review). Archives already published
 * are mended too: they are unpacked on each build.
 * @param {string} html
 * @param {string} base the site's base ('/')
 * @param {string} version the archived page's version ('0.37')
 * @param {Set<string>} versions every version versions.json lists, served or retired
 */
export function linkSiblings(html, base, version, versions) {
  const own = `${base}v${version}/`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const link = new RegExp(`href="${own}v(\\d+(?:\\.\\d+)?)(?=[/"?#])`, 'g')
  let out = ''
  let at = 0
  for (const [start, end] of versionMenus(html)) {
    out += html.slice(at, start) + html.slice(start, end)
      .replace(link, (all, v) => (versions.has(v) ? `href="${base}v${v}` : all))
      // The version list's own row: no longer the latest (the menus' own entry: markMenu)
      .replace(new RegExp(`(<a href="${own}">v?\\d[^<]*</a>) \\((?:<span\\b[^>]*>)?[^<()]*(?:</span>)?\\)`), '$1')
    at = end
  }
  return out + html.slice(at)
}

/**
 * An archived page's version menu, as of now: built when its version was the latest, its own entry said "(latest)".
 * The label leaves that entry, and an entry before it, in the archive's own word for latest, goes to the same page in
 * the latest docs (the banner's link; without a banner, their home). Archives already published are mended on fetch.
 * @param {string} html
 * @param {string} base the site's base ('/')
 * @param {string} version the archived page's version ('0.37')
 */
export function markMenu(html, base, version) {
  const own = `${base}v${version}/`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const latest = new RegExp(`<div class="${BANNER}"[^>]*>[^<]*<a href="([^"]*)"`).exec(html)?.[1] ?? base
  const current = new RegExp(`(<li>)?<a\\b([^>]*\\bhref="${own}[^"]*"[^>]*\\baria-current="true"[^>]*)>(v?\\d[^<]*?) \\(((?:<span\\b[^>]*>)?[^<()]*(?:</span>)?)\\)</a>`, 'g')
  return html.replace(current, (_, li, attrs, name, word) => {
    const rest = attrs.replace(/\s*\bhref="[^"]*"/, '').replace(/\s*\baria-current="true"/, '').replace(/\bfont-semibold text-accent\b/, 'text-fg')
    const entry = `<a href="${latest}"${rest}>${word}</a>`
    return li ? `<li>${entry}</li><li><a${attrs}>${name}</a>` : `${entry}<a${attrs}>${name}</a>`
  })
}

/**
 * An archived page's version menu, with the versions archived since (#915): built when its version was the latest, it
 * listed only older ones. Each version in `newer` (newest first) goes in before the page's own entry, to the same page
 * in that version (linkArchived then sends a page that version lacks to its home), shaped as that entry, without its
 * current mark. Run after markMenu, on each deploy: a version already in the menu isn't added again.
 * @param {string} html
 * @param {string} base the site's base ('/')
 * @param {string} version the archived page's version ('0.23')
 * @param {string[]} newer the served versions newer than it, newest first
 */
export function markNewer(html, base, version, newer) {
  const own = `${base}v${version}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const current = new RegExp(`(<li>)?<a\\b([^>]*?)\\s*\\bhref="${own}([/?#][^"]*|)"([^>]*\\baria-current="true"[^>]*)>`)
  let out = ''
  let at = 0
  for (const [start, end] of versionMenus(html)) {
    const menu = html.slice(start, end)
    const m = current.exec(menu)
    const missing = m ? newer.filter((v) => !new RegExp(`href="${base}v${v.replace(/\./g, '\\.')}[/?#"]`).test(menu)) : []
    if (!m || !missing.length) { out += html.slice(at, end); at = end; continue }
    const [, li, before, path, after] = /** @type {string[]} */ (m)
    const attrs = (before + after).replace(/\s*\baria-current="true"/, '').replace(/\bfont-semibold text-accent\b/, 'text-fg')
    const entries = missing.map((v) => `<a href="${base}v${v}${path}"${attrs}>v${v}</a>`).map((a) => (li ? `<li>${a}</li>` : a))
    out += html.slice(at, start) + menu.slice(0, m.index) + entries.join('') + menu.slice(m.index)
    at = end
  }
  return out + html.slice(at)
}

/** A page's path from its file in the built site: 'guide/lists/index.html' → '/guide/lists'. @param {string} file */
export function pagePath(file) {
  const p = file.replace(/(^|\/)index(\.frag)?\.html$/, '').replace(/\.html$/, '')
  return /^(404|500)$/.test(p) ? '/' : '/' + p
}

/**
 * What a link into an archive may point at: each page's path ('/guide/lists', as pagePath gives it) and each file's own
 * ('/guide/lists/index.html', '/assets/app.css'). @param {string[]} files the archive's files, relative to it
 */
export const archivePaths = (files) =>
  new Set([...files.filter((f) => f.endsWith('.html')).map(pagePath), ...files.map((f) => '/' + f)])

/**
 * The live site's links into archived versions, kept to pages each has: the version menu links the page being read to
 * the same path in every version, and a page newer than one of them would be a 404 there; such a link goes to that
 * version's home instead. Other links, and links to a file the archive has, are left as they are.
 * @param {string} html
 * @param {string} base the site's base ('/')
 * @param {Map<string, Set<string>>} pages each served version's paths, as archivePaths gives them
 * @param {string} [own] on an archived page, its version: its links into itself were checked when it was built and stay
 */
export function linkArchived(html, base, pages, own) {
  return html.replace(/href="([^"]*)"/g, (all, href) => {
    const m = /^v(\d+(?:\.\d+)?)(\/[^?#]*)?/.exec(href.startsWith(base) ? href.slice(base.length) : '')
    const has = m && m[1] !== own && pages.get(/** @type {string} */ (m[1]))
    if (!has) return all
    const path = (m[2] ?? '/').replace(/(.)\/$/, '$1')
    // The archive's paths are file names; a link spells them as a URL (a%20b): compare decoded (#1741 review).
    // Each segment decoded whole: decodeURI keeps %2B, %2F, %23… as they are, and C++.pdf would not match (#1804 review)
    let named = path
    try { named = path.split('/').map(decodeURIComponent).join('/') } catch {}
    return has.has(named) ? all : `href="${base}v${m[1]}/"`
  })
}

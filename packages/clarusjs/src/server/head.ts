// Every page's <head>: <cl-head> contents moved in from the page, a title template, site-wide tags and a final
// transform. Page tags win over site tags with the same key (title, meta name/property, canonical link…).
import { baseUrl } from '../runtime/attrs.ts'
import { escape, json } from '../runtime/html.ts'

/**
 * A head tag as data: ['meta', { name: 'theme-color', content: '#fff' }], ['script', { src }, ''].
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#head
 */
export type HeadTag = [tag: string, attrs: Record<string, string | true>, content?: string]

export type HeadOptions = {
  /** '%s · Site': wraps the document's <title>. A <title> inside <cl-head> is used as written, unless it has `template`. */
  titleTemplate?: string
  /** Tags on every page, unless the page has its own with the same key. */
  tags?: HeadTag[]
  /** Structured data on every page (schema.org WebSite, Organization…): one JSON-LD script per object. */
  jsonLd?: object | object[]
  /** The site's public address: canonical URLs and social cards (Open Graph, Twitter) on every page. */
  site?: SiteOptions
  /** Vite's base ('/' or '/docs/'): public files and pages live under it. */
  base?: string
  /** Last word on the head's HTML (from src/head.ts in an app). */
  transform?: (head: string, page: { route: string; path: string }) => string
}

/**
 * The site's public address and card defaults.
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#site
 */
export type SiteOptions = {
  /** The site's address, with its scheme: `'https://example.com'`. Canonical URLs, social cards and the sitemap use it. */
  url: string
  /** The site's name, as `og:site_name` on every page. */
  name?: string
  /**
   * The social card image of a page that sets no `og:image`: a full URL, or a path from the site's root. Or an object
   * with its size and text alternative, written as `og:image:width`, `og:image:height`, `og:image:alt` and
   * `twitter:image:alt`. A file in `public/` gets its width and height read at build time when they're left out.
   */
  image?: string | SiteImage
  /**
   * The language of a page that has no `<html>` of its own (no document layout), as its `<html lang>`: `'en'` if unset.
   * A page or layout that writes `<html lang>` keeps its own.
   */
  lang?: string
}

/**
 * The site's social card image with what cards say about it (#852·4).
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#site
 */
export type SiteImage = {
  /** A full URL, or a path from the site's root. */
  url: string
  /** In pixels: with the height, Facebook can show the image on the first share of a link. */
  width?: number
  height?: number
  /** What the image shows, for people who can't see it. */
  alt?: string
}

const VOID = new Set(['meta', 'link', 'base'])

// repeated Open Graph properties (#1025)
const MANY = /^(article:(tag|author)|og:locale:alternate|book:(tag|author)|video:(tag|actor|director|writer)|music:(song|album|musician))$/

export function renderTag([tag, attrs, content]: HeadTag, base = '/'): string {
  // a root-relative URL (an icon, a stylesheet, a script) gets the site's base, as in templates
  const a = Object.entries(attrs).map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escape(baseUrl(base, k, v) as string)}"`)).join('')
  return VOID.has(tag) && content === undefined ? `<${tag}${a}>` : `<${tag}${a}>${content ?? ''}</${tag}>`
}

// An attribute by name, in a tag whose quoted values are blanked: one regex per name (a fixed list), compiled once
const ATTRS = new Map<string, RegExp>()
const attrRe = (n: string) => ATTRS.get(n) ?? ATTRS.set(n, new RegExp(`\\s${n}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`, 'i')).get(n)!

/** What makes two head tags the same tag: the page's wins. Tags without a key are never merged. */
function key(tag: string): string | undefined {
  const name = /^<([a-z]+)/i.exec(tag)?.[1]!.toLowerCase()
  // Attributes are found with quoted values blanked (same offsets), so `name=x` inside a content="…" is no attribute
  // (#1953); their values are read from the tag itself.
  const bare = tag.replace(/"[^"]*"|'[^']*'/g, (q) => q[0] + ' '.repeat(q.length - 2) + q[0])
  const attr = (n: string) => {
    const m = attrRe(n).exec(bare)
    if (!m) return undefined
    const v = tag.slice(m.index, m.index + m[0].length).replace(/^[^=]*=\s*/, '')
    return /^["']/.test(v) ? v.slice(1, -1) : v
  }
  if (name === 'title' || name === 'base') return name
  if (name === 'meta') {
    // an attribute named charset, not the word in another's value (content="A charset guide")
    if (/\scharset\b/i.test(bare)) return 'meta:charset'
    if (MANY.test(attr('property') ?? '')) return `meta:property:${attr('property')}:${attr('content')}`
    // a meta's media is part of its key: a light and a dark theme-color are two tags (#1188)
    for (const n of ['name', 'property', 'http-equiv']) if (attr(n) !== undefined) return `meta:${n}:${attr(n)}${attr('media') ? ' ' + attr('media') : ''}`
  }
  if (name === 'link' && attr('rel')?.toLowerCase() === 'canonical') return 'link:canonical' // rel="Canonical" too (#1953)
  return undefined
}

// The head's top-level tags: elements with content (title, script, style, noscript) or void ones.
// A `>` inside a quoted value (content="A > B") is the value's, not the tag's end.
const TAGS = /<(title|script|style|noscript|template)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<(?:meta|link|base)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi

/** Tags are found in the comment-masked text (same offsets) and copied from the original: comments stay comments. */
// #2150: a span's key is read once, when first asked for: merging compares each tag with every other. It lives on the
// span, so with the response's spans (never in a table across requests, which would keep pages' text alive).
type Span = { at: number; text: string; readonly key: string | undefined }
function spansOf(html: string, mask: (html: string) => string): readonly Span[] {
  // #2150: once per version of the head in a response (its mask function is the response's): merging asks again per tag
  const known = SPANS.get(mask) ?? SPANS.set(mask, new Map()).get(mask)!
  let spans = known.get(html)
  if (!spans) known.set(html, (spans = Object.freeze(spansIn(html, mask))))
  return spans
}
const SPANS = new WeakMap<(html: string) => string, Map<string, readonly Span[]>>()
function spansIn(html: string, mask: (html: string) => string): Span[] {
  return [...mask(html).matchAll(TAGS)].map((m) => {
    const text = html.slice(m.index!, m.index! + m[0].length)
    let k: string | undefined | null = null
    return { at: m.index!, text, get key() { return k === null ? (k = key(text)) : k } }
  })
}

/** `tag` in place of the head's tag with the same key, or added at the end. */
function setTag(head: string, tag: string, mask: (html: string) => string): string {
  const k = key(tag)
  const same = k ? spansOf(head, mask).find((t) => t.key === k) : undefined
  return same ? head.slice(0, same.at) + tag + head.slice(same.at + same.text.length) : head + tag
}

/** An error page: a status page's route (/404, /500, /403: #1954), or a page answering with an error status (#1942). */
const errorPage = (page: { route: string; status?: number }) => /^\/[45]\d\d$/.test(page.route) || (page.status ?? 200) >= 400

/**
 * The full document `html` with its head completed, in order: <cl-head> tags from the page (they win), the title
 * template, site tags for keys the page left unset, canonical and social defaults for keys still unset, JSON-LD,
 * then the transform. `mask` blanks comments (keeping offsets), so tag-shaped text in comments is never used.
 */
export function completeHead(html: string, mask: (html: string) => string, options: HeadOptions, page: { route: string; path: string; status?: number }): string {
  // <cl-head> anywhere in the page: its contents join the head, and it leaves the body. The page's own (marked
  // data-cl-page by the compiler) go last, so they win over its layouts' whatever the document order (#850·5).
  const layouts: string[] = []
  const pageOwn: string[] = []
  for (const m of [...mask(html).matchAll(/<cl-head(\s+data-cl-page)?>([\s\S]*?)<\/cl-head>/gi)].reverse()) {
    const inner = m.index! + m[0].indexOf('>') + 1
    ;(m[1] ? pageOwn : layouts).unshift(...spansOf(html.slice(inner, m.index! + m[0].length - '</cl-head>'.length), mask).map((t) => t.text))
    html = html.slice(0, m.index) + html.slice(m.index! + m[0].length)
  }
  const own = [...layouts, ...pageOwn]
  const fromPage = new Set(pageOwn.map((_, i) => layouts.length + i))
  // A document without a <head> gets one, right after <html>, so nothing is lost.
  if (mask(html).search(/<head\b[^>]*>/i) === -1) {
    const tag = /<html\b[^>]*>/i.exec(mask(html))
    if (!tag) return html
    html = html.slice(0, tag.index + tag[0].length) + '<head></head>' + html.slice(tag.index + tag[0].length)
  }
  const masked = mask(html)
  const open = /<head\b[^>]*>/i.exec(masked)!
  const close = masked.search(/<\/head\s*>/i)
  if (close === -1) return html
  const start = open.index + open[0].length
  let head = html.slice(start, close)
  const find = (k: string) => spansOf(head, mask).find((t) => t.key === k)
  // the winning title (#1952): own's last, set last below, the page's over its layouts'
  const rawTitle = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(own.findLast((t) => key(t) === 'title') ?? find('title')?.text ?? '')?.[1] ?? ''
  const title = find('title')
  // A page's own <title> gets the template too (#850·5, since 0.38), as does a layout's <title template> (or
  // data-cl-template: a Markdown page with no layout to write it); template="false" keeps one as written.
  for (let i = 0; i < own.length; i++) {
    if (key(own[i]!) !== 'title') continue
    if (/^<title\b[^>]*\stemplate\s*=\s*["']?false\b/i.test(own[i]!)) { own[i] = own[i]!.replace(/\s+template\s*=\s*["']?false["']?/i, ''); continue }
    if (!fromPage.has(i) && !/^<title\b[^>]*\s(?:data-cl-)?template\b/i.test(own[i]!)) continue
    own[i] = own[i]!.replace(/\s+(?:data-cl-)?template(?:\s*=\s*"[^"]*")?(?=[\s>])/i, '').replace(/(<title\b[^>]*>)([\s\S]*?)(<\/title\s*>)/i, (_, a: string, text: string, b: string) =>
      options.titleTemplate ? a + escape(options.titleTemplate).replace('%s', () => text) + b : a + text + b)
  }
  if (options.titleTemplate && title && !own.some((t) => key(t) === 'title')) {
    const wrapped = title.text.replace(/(<title\b[^>]*>)([\s\S]*?)(<\/title\s*>)/i, (_, a: string, text: string, b: string) => a + escape(options.titleTemplate!).replace('%s', () => text) + b)
    head = head.slice(0, title.at) + wrapped + head.slice(title.at + title.text.length)
  }
  for (const tag of own) head = setTag(head, tag, mask)
  // What the page itself set, before site tags fill in: its og:image and og:url are resolved against the page.
  const pageSet = { image: content(find('meta:property:og:image')?.text), url: content(find('meta:property:og:url')?.text) }
  const fill = (tag: string) => { if (!find(key(tag) ?? '')) head += tag }
  for (const t of options.tags ?? []) {
    const tag = renderTag(t, options.base && !/^https?:\/\//.test(options.base) ? options.base : '/')
    if (key(tag)) fill(tag)
    else head += tag
  }
  // The status pages (404, 500, 403…), served for any URL that fails, are never indexed (#852, #1954): a page's own robots tag wins. Nor is
  // a page answering with an error status (status(404) in its load(), #1942).
  if (errorPage(page)) fill('<meta name="robots" content="noindex">')
  head = social(head, rawTitle, options, page, pageSet, mask)
  for (const data of [options.jsonLd ?? []].flat()) head += `<script type="application/ld+json">${json(data)}</script>`
  if (options.transform) head = options.transform(head, page)
  return html.slice(0, start) + head + html.slice(close)
}

const decode = (html: string) => html.replace(/&(#x?[\da-f]+|amp|lt|gt|quot|apos|#39);/gi, (m, e: string) => {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
  if (e[0] !== '#') return named[e.toLowerCase()] ?? m
  return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
})

/** A tag's content attribute, decoded ('' when there is no tag or attribute). */
function content(tag: string | undefined): string {
  const m = /\scontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag ?? '')
  return decode(m ? m[1] ?? m[2] ?? m[3] ?? '' : '')
}

/** Where a document's head content starts and ends (offsets in `html`), if it has one. */
function headOf(html: string, mask: (html: string) => string): [number, number] | undefined {
  const masked = mask(html)
  const open = /<head\b[^>]*>/i.exec(masked)
  const close = masked.search(/<\/head\s*>/i)
  return open && close !== -1 ? [open.index + open[0].length, close] : undefined
}

/**
 * The head tags a page's fragment carries (#849 P8): its meta tags by name (not the viewport, the site's, or cl-build,
 * the fragment's own) or property, its canonical link and its hreflang alternates, and its stylesheets and styles.
 * Fragment navigation puts them in for the old page's, so a description, canonical or og:* tag never stays from the page
 * before, and a page's own sheet comes with it.
 */
export function fragmentTags(html: string, mask: (html: string) => string, sent = ''): string {
  const at = headOf(html, mask)
  if (!at) return ''
  // hreflang alternates too (#1945): the next page's languages, not the last one's
  const alternate = (t: string) => /^<link\b/i.test(t) && /\srel\s*=\s*["']?alternate\b/i.test(t) && /\shreflang\s*=/i.test(t)
  // and its stylesheets and <style>s, in order (#1968: a <cl-head> <link rel="stylesheet">), as the router carries them
  // (#905), but those already `sent` (the page's built CSS links)
  const sheet = (t: string) => /^<(?:style\b|link\b[^>]*\brel\s*=\s*["']?stylesheet\b)/i.test(t)
  return spansOf(html.slice(...at), mask).map((t) => t.text).filter((t) => (sheet(t) && !sent.includes(t)) || alternate(t) || (/^(meta:(name|property)|link:canonical)/.test(key(t) ?? '') && !/^meta:name:(viewport|cl-build)( |$)/i.test(key(t)!))).join('')
}

/**
 * The completed `shell` with the completed `page`'s head tags that have a key (title, meta name/property, canonical;
 * not its charset) in place of its own, or after its viewport: a client route's shell, so a shared link
 * unfurls without JavaScript (#852). Set after the shell's own completion, so a tag both add (a transform's) isn't doubled.
 */
export function withPageTags(shell: string, page: string, mask: (html: string) => string): string {
  const from = headOf(page, mask)
  const to = headOf(shell, mask)
  if (!from || !to) return shell
  let head = shell.slice(...to)
  let added = '' // tags the shell has no key for: early in its head (after the viewport), where unfurlers look first
  let sheets = '' // the page's own stylesheets (a layout's <link rel="stylesheet">, <style>; #905): at the end
  // The first page's; on a client navigation the router swaps them for the next page's (router.ts swapIn, #1678).
  for (const t of spansOf(page.slice(...from), mask)) {
    const k = t.key
    if (k === undefined && /^<(?:style\b|link\b[^>]*\brel\s*=\s*["']?stylesheet\b)/i.test(t.text) && !head.includes(t.text)) sheets += t.text
    if (k === undefined || k === 'meta:charset') continue
    const same = spansOf(head, mask).find((s) => s.key === k)
    // A viewport is added (unless the same): the router falls back to the shell's for a page without one (#1063).
    if (same && k !== 'meta:name:viewport') head = setTag(head, t.text, mask)
    else if (same?.text !== t.text) added += t.text
  }
  const viewport = spansOf(head, mask).find((s) => s.key === 'meta:name:viewport')
  const at = viewport ? viewport.at + viewport.text.length : 0
  head = head.slice(0, at) + added + head.slice(at) + sheets
  return shell.slice(0, to[0]) + head + shell.slice(to[1])
}

/**
 * Canonical URL and social card tags from site.url, filling only keys still unset. The page's own og:image and
 * og:url are made absolute (root-relative: under the base; relative: against the page). Without site.url, a relative
 * og:image or og:url can't be made absolute, so it is an error instead of a card that silently breaks.
 */
function social(head: string, title: string, options: HeadOptions, page: { route: string; path: string; status?: number }, pageSet: { image: string; url: string }, mask: (html: string) => string): string {
  const find = (k: string) => spansOf(head, mask).find((t) => t.key === k)
  const relative = (u: string) => u !== '' && !/^[a-z][\w+.-]*:|^\/\//i.test(u)
  if (!options.site) {
    for (const k of ['meta:property:og:image', 'meta:property:og:url']) {
      const value = content(find(k)?.text)
      if (relative(value)) throw new Error(`${page.path}: ${k.slice(14)} "${value}" is relative: set site.url in the clarusjs plugin so it can be made absolute`)
    }
    return head
  }
  const root = new URL(basePath(options.base), options.site.url.replace(/\/?$/, '/'))
  // './' keeps the request path a path under the root: '/https:/evil.com' must not become another site.
  const url = new URL(`./${page.path.slice(1)}`, root).href
  const prefix = basePath(options.base).replace(/\/$/, '')
  // root-relative: under the site's base (once: one already under it, as templates write it now, stays as it is)
  const absolute = (u: string) => (u.startsWith('/') && !u.startsWith('//')
    ? (prefix && (u === prefix || u.startsWith(prefix + '/')) ? new URL(u, root.origin).href : new URL(u.slice(1), root).href)
    : new URL(u, url).href) // against the page's URL, as the browser resolves it (#1953): img/a.png on /guide/intro is /guide/img/a.png
  for (const [property, value] of [['og:image', pageSet.image], ['og:url', pageSet.url]] as const) {
    if (relative(value)) head = setTag(head, `<meta property="${property}" content="${escape(absolute(value))}">`, mask)
  }
  const set = (k: string) => !!find(k)
  const add = (tag: string) => { if (!set(key(tag)!)) head += tag }
  const own = content(find('meta:property:og:image')?.text)
  const site: SiteImage = typeof options.site.image === 'string' ? { url: options.site.image } : options.site.image ?? { url: '' }
  const image = own || site.url
  const description = content(find('meta:name:description')?.text)
  // An error page has no address of its own: no canonical or og:url (#852).
  const error = errorPage(page)
  if (!error) add(`<link rel="canonical" href="${escape(url)}">`)
  if (title.trim()) add(`<meta property="og:title" content="${escape(decode(title))}">`) // none rather than a blank card (#852)
  if (description) add(`<meta property="og:description" content="${escape(description)}">`)
  if (!error) add(`<meta property="og:url" content="${escape(url)}">`)
  add('<meta property="og:type" content="website">')
  if (options.site.name) add(`<meta property="og:site_name" content="${escape(options.site.name)}">`)
  if (image) add(`<meta property="og:image" content="${escape(relative(image) ? absolute(image) : image)}">`)
  // The site's image's size and alt, only on the site's image: a page's own og:image has its own (#852·4)
  if (image && !own) {
    if (site.width && site.height) add(`<meta property="og:image:width" content="${site.width}">`), add(`<meta property="og:image:height" content="${site.height}">`)
    if (site.alt) add(`<meta property="og:image:alt" content="${escape(site.alt)}">`), add(`<meta name="twitter:image:alt" content="${escape(site.alt)}">`)
  }
  add(`<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`)
  return head
}

/**
 * Vite's base as the path pages live under. A full-URL base (https://cdn.example.com/docs/) moves only the assets, as
 * in Vite: pages stay at the site's root, '/' (#653; the compiler, navigate() and the link checker agree).
 */
export function basePath(base = '/'): string {
  return /^https?:\/\//i.test(base) ? '/' : base
}

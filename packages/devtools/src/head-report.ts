// The Head and SEO tab's report: the page's <head> as search engines and social cards read it. Pure, from the page's
// own document (the panel reaches it through `parent`).
// ponytail: no "set by" (page, layout or the head option): the browser sees only the merged head; the server would
// have to record each tag's source.

export type HeadRow = { tag: string; value: string; note: string; ok: boolean }
export type HeadReport = {
  rows: HeadRow[]
  /** Rows with nothing set that should be. */
  missing: number
  /** Rows that fall back to another tag. */
  fallback: number
  search: { site: string; crumbs: string; title: string; description: string }
  /** `imageHost` is set when the image is on another origin than the page: the panel loads it only when asked. */
  card: { image: string; imageHost: string; title: string; description: string; host: string }
}

const TITLE_MAX = 60
const MISSING = 'Missing'

export function readHead(doc: Document, url: string): HeadReport {
  const meta = (attr: string, name: string) => doc.querySelector<HTMLMetaElement>(`meta[${attr}="${name}"]`)?.content.trim() ?? ''
  const at = new URL(url)
  const title = doc.title.trim()
  const description = meta('name', 'description')
  const canonical = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.getAttribute('href') ?? ''
  const image = meta('property', 'og:image')
  const imageUrl = image ? URL.parse(image, at) : null
  const ogTitle = meta('property', 'og:title')
  const lang = doc.documentElement.lang.trim()
  const robots = meta('name', 'robots')
  const types = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => {
    try { return String((JSON.parse(s.textContent ?? '') as { '@type'?: unknown })['@type'] ?? '?') } catch { return 'invalid JSON' }
  })
  const chars = (s: string) => `${[...s].length} chars`
  const rows: HeadRow[] = [
    { tag: 'Title', value: title || MISSING, note: !title ? '' : [...title].length > TITLE_MAX ? `${chars(title)}: search results show about ${TITLE_MAX}` : chars(title), ok: !!title && [...title].length <= TITLE_MAX },
    { tag: 'Description', value: description || MISSING, note: description ? chars(description) : '', ok: !!description },
    { tag: 'Canonical', value: canonical || MISSING, note: '', ok: !!canonical },
    { tag: 'og:image', value: image || MISSING, note: image && !imageUrl ? 'not a valid URL' : image && !/^https?:\/\//.test(image) ? 'relative: social sites need a full URL' : '', ok: !!imageUrl && /^https?:\/\//.test(image) },
    { tag: 'og:title', value: ogTitle || 'Falls back to the title', note: '', ok: !!ogTitle },
    { tag: 'lang', value: lang || MISSING, note: '', ok: !!lang },
    { tag: 'robots', value: robots || 'index, follow', note: robots ? '' : 'not set: the default', ok: !/noindex/i.test(robots) },
    { tag: 'JSON-LD', value: types.join(', ') || 'None', note: types.length ? `${types.length} block${types.length === 1 ? '' : 's'}` : '', ok: !types.includes('invalid JSON') },
  ]
  return {
    rows,
    missing: rows.filter((r) => r.value === MISSING).length,
    fallback: ogTitle ? 0 : 1,
    search: {
      site: meta('property', 'og:site_name'),
      crumbs: [at.host, ...at.pathname.split('/').filter(Boolean)].join(' › '),
      title: title || at.href,
      description: description || 'No description: search engines pick text from the page.',
    },
    card: { image: imageUrl?.href ?? '', imageHost: imageUrl && imageUrl.origin !== at.origin ? imageUrl.host : '', title: ogTitle || title, description: meta('property', 'og:description') || description, host: at.host },
  }
}

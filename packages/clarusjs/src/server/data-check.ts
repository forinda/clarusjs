// What a page sends to the browser (island props and state, client-route data) is readable there: warn, once each,
// about keys that look private and about large payloads. Server-only, and run on the HTML the handler sends, so the
// browser runtime (which also serializes, for client routes) carries none of it.
import { parse, stringify, table } from '../runtime/serialize.ts'
import { maskRaw, startTags, swapRegion } from './swap.ts'

const SENSITIVE = /^(password|passwd|password_?hash|secret|\w*Secret|api_?key|private_?key|access_?token|refresh_?token|ssn)$/i
const LARGE = 32_768
const warned = new Set<string>()

const once = (key: string, message: string) => {
  if (warned.has(key)) return
  warned.add(key)
  console.warn(`[clarusjs] ${message}: send only the fields it shows (https://clarusjs.com/guide/auth)`)
}

const keys = (value: unknown, path: string, where: string, seen: Set<object>): void => {
  if (!value || typeof value !== 'object' || seen.has(value)) return
  seen.add(value)
  for (const [key, item] of Object.entries(value)) {
    const at = path ? `${path}.${key}` : key
    if (SENSITIVE.test(key)) once(`${where} ${at}`, `${where}: ${at} looks private, and is sent to the browser in the page`)
    keys(item, at, where, seen)
  }
}

/** `value`, sent as `text` (a client route's data), warned about under `where`. @internal */
export function checkData(where: string, value: unknown, text: string): void {
  keys(value, '', where, new Set())
  if (text.length > LARGE) once(`${where} size`, `${where}: ${(text.length / 1024).toFixed(0)} KB of data is sent to the browser in the page`)
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }
const checked = new Set<string>()
let staleSaid = false

/**
 * A route's page, looked at the first time the route renders: content before its <html> (a layout wrapping a
 * full-document layout, #1125), aria-current outside a swap region (#849), and its islands' props and state.
 * @internal
 */
export function checkPage(route: string, html: string, options: { fragments?: boolean; table?: string[]; seeds?: [unknown[], unknown][] } = {}): void {
  if (checked.has(route)) return
  checked.add(route)
  // With fragments on, only the data-cl-swap region changes on a navigation: an aria-current outside it (a layout's
  // active link) goes on naming the first page. Said once for the site: it's the layout's, not one page's.
  // Live tags only: not a commented-out link, nor the name as text in a value or a script (#1346 review)
  const masked = options.fragments && !staleSaid ? maskRaw(html) : ''
  const region = masked ? swapRegion(masked) : undefined
  if (region && [...startTags(masked)].some((t) => t.names.includes('aria-current') && (t.index < region[0] || t.index >= region[1]))) {
    staleSaid = true
    console.warn(`[clarusjs] ${route}: aria-current outside the page's data-cl-swap region keeps the first page's value after a client navigation (nothing outside the region updates): put the links in the region, or swap the whole body (https://clarusjs.com/guide/fragment-navigation#choosing-whats-swapped)`)
  }
  // Before <html>, only a doctype, comments, whitespace and <cl-head> (moved to the head) are fine: anything else, and
  // the head's stylesheets after it, the browser puts in <body>, so it paints unstyled.
  const before = /^([\s\S]*?)<html[\s>]/i.exec(html.replace(/<!--[\s\S]*?-->/g, ''))?.[1]
  if (before?.replace(/<!doctype[^>]*>|<cl-head\b[^>]*>[\s\S]*?<\/cl-head>|\s/gi, '')) {
    console.warn(`[clarusjs] ${route}: content before <html> (a layout around a full-document layout?) goes into <body>, the head's stylesheets too: https://clarusjs.com/guide/layouts#the-document-goes-outermost`)
  }
  // #838 P4: the page's cache seeds are sent too
  for (const [key, value] of options.seeds ?? []) checkData(`${route} seed ${JSON.stringify(key)}`, value, stringify(value))
  // #837 P1: references read the page's table, so values moved there are looked at too (and sized as sent)
  const shared = options.table?.length ? options.table.map((t) => JSON.parse(t) as unknown) : undefined
  if (shared) table(shared)
  try { for (const [tag] of html.matchAll(/<cl-island\s[^>]*>/g)) {
    const name = /\sc="([^"]*)"/.exec(tag)?.[1]
    for (const [, kind, raw] of tag.matchAll(/\s([ps])="([^"]*)"/g)) {
      const text = raw!.replace(/&(amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]!)
      let value: unknown
      try { value = parse(text) } catch { continue }
      checkData(`${route} <${name}> ${kind === 'p' ? 'props' : 'state'}`, value, shared ? stringify(value) : text)
    }
  } } finally { if (shared) table([]) }
}

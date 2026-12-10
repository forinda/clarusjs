// What a page sends to the browser (island props and state, client-route data) is readable there: warn, once each,
// about keys that look private and about large payloads. Server-only, and run on the HTML the handler sends, so the
// browser runtime (which also serializes, for client routes) carries none of it.
import { parse } from '../runtime/serialize.ts'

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

/**
 * A route's page, looked at the first time the route renders: content before its <html> (a layout wrapping a
 * full-document layout, #1125), and its islands' props and state. @internal
 */
export function checkPage(route: string, html: string): void {
  if (checked.has(route)) return
  checked.add(route)
  // Before <html>, only a doctype, comments, whitespace and <cl-head> (moved to the head) are fine: anything else, and
  // the head's stylesheets after it, the browser puts in <body>, so it paints unstyled.
  const before = /^([\s\S]*?)<html[\s>]/i.exec(html.replace(/<!--[\s\S]*?-->/g, ''))?.[1]
  if (before?.replace(/<!doctype[^>]*>|<cl-head>[\s\S]*?<\/cl-head>|\s/gi, '')) {
    console.warn(`[clarusjs] ${route}: content before <html> (a layout around a full-document layout?) goes into <body>, the head's stylesheets too: https://clarusjs.com/guide/layouts#the-document-goes-outermost`)
  }
  for (const [tag] of html.matchAll(/<cl-island\s[^>]*>/g)) {
    const name = /\sc="([^"]*)"/.exec(tag)?.[1]
    for (const [, kind, raw] of tag.matchAll(/\s([ps])="([^"]*)"/g)) {
      const text = raw!.replace(/&(amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]!)
      let value: unknown
      try { value = parse(text) } catch { continue }
      checkData(`${route} <${name}> ${kind === 'p' ? 'props' : 'state'}`, value, text)
    }
  }
}

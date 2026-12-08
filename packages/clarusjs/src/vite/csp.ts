// The `csp` option (#898): a Content-Security-Policy for the built site, in _headers' /* rule (so Netlify, Cloudflare,
// `clarusjs serve`, vite preview and the adapters' functions send it). Every inline <script> and <style> in the built
// pages is allowed by its hash, so neither needs 'unsafe-inline'. Build-time only: nothing reaches the browser.
// ponytail: hashes, no nonces; a server route's or a client page's own inline script needs its hash in `directives`.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export type CspOption = {
  /** Directives to set, each replacing the default's sources; the pages' hashes are added to script-src and style-src. */
  directives?: Record<string, string[]>
  /** Send it as `Content-Security-Policy-Report-Only`: violations are reported, nothing is blocked. */
  reportOnly?: boolean
}

const sha = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`

/** The hash sources of `html`'s inline scripts the browser checks, and of its inline styles, in order. */
export function inlineHashes(html: string): { script: string[]; style: string[] } {
  const out = { script: [] as string[], style: [] as string[] }
  // One pass: a comment is skipped whole (a script in one isn't a script), and a script's body is taken as it stands
  // (a "<!--" in its code is text). Attribute values are quoted strings: a > in one doesn't end the tag.
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(script|style)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/\1\s*>/gi)) {
    const [, tag, attrs = '', body = ''] = m
    if (!tag) continue
    // The browser reads CRLF and CR as LF before it hashes
    const text = body.replace(/\r\n?/g, '\n')
    const type = /\stype\s*=\s*["']?([^"'\s>]*)/i.exec(attrs)?.[1] ?? ''
    if (tag.toLowerCase() === 'style') out.style.push(sha(text))
    // Scripts it runs, and import maps and speculation rules, which it checks too; not JSON data or external files.
    else if (!/\ssrc\s*=/i.test(attrs) && /^(module|importmap|speculationrules|(text|application)\/(java|ecma)script)?$/i.test(type)) out.script.push(sha(text))
  }
  return out
}

/** The header's name and value for the site built into `out`. `origin`: a CDN base's origin, allowed for assets. */
export function cspHeader(out: string, csp: CspOption, origin = ''): [string, string] {
  const script = new Set<string>()
  const style = new Set<string>()
  for (const file of readdirSync(out, { recursive: true }) as string[]) {
    if (!file.endsWith('.html')) continue
    const found = inlineHashes(readFileSync(resolve(out, file), 'utf8'))
    for (const h of found.script) script.add(h)
    for (const h of found.style) style.add(h)
  }
  const self = ["'self'", ...(origin ? [origin] : [])]
  const directives: Record<string, string[]> = {
    'default-src': self, 'script-src': self, 'style-src': self,
    // style="" attributes (written in templates, or by highlighters) can't be hashed one by one: allowed. Bindings are
    // written through CSSOM, which the policy doesn't govern.
    'style-src-attr': ["'unsafe-inline'"],
    'img-src': [...self, 'data:'], 'font-src': self, 'object-src': ["'none'"], 'base-uri': ["'self'"], 'form-action': ["'self'"], 'frame-ancestors': ["'self'"],
    ...csp.directives,
  }
  directives['script-src'] = [...directives['script-src']!, ...script]
  directives['style-src'] = [...directives['style-src']!, ...style]
  for (const [name, sources] of Object.entries(directives)) {
    // A ; or , would end the directive or the policy: another one, unchecked, could follow.
    if (/[;,\r\n]/.test(name + sources.join(' '))) throw new Error(`clarusjs: csp.directives['${name}']: no ; , or line breaks`)
  }
  return [csp.reportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy', Object.entries(directives).map(([name, sources]) => [name, ...sources].join(' ')).join('; ')]
}

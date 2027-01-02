// HTML as plain text (#2120): what renderText() gives, the text part of an email beside renderDocument()'s HTML.
// A small walk over the tags, not a full HTML parser: it reads what a view renders (well-formed, escaped markup).
// ponytail: no line wrapping; a mail client shows long lines as they are.

const SKIP = new Set(['head', 'style', 'script', 'title', 'template', 'cl-head'])
const BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'blockquote', 'address', 'figure', 'figcaption', 'form', 'fieldset', 'table', 'dl', 'dt', 'dd', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', euro: '€' }

// Latin-1's named entities, U+00A0 to U+00FF in order (#2237), and common symbols; by exact name (&Eacute; is É)
const LATIN1 = ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest ' +
  'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig ' +
  'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml').split(' ')
const SYMBOLS: Record<string, string> = { OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ', fnof: 'ƒ', circ: 'ˆ', tilde: '˜', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', sbquo: '‚', bdquo: '„', dagger: '†', Dagger: '‡', bull: '•', permil: '‰', prime: '′', Prime: '″', lsaquo: '‹', rsaquo: '›', larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔', minus: '−', le: '≤', ge: '≥', ne: '≠', infin: '∞', check: '✓', hearts: '♥', star: '☆' }
const EXACT: Record<string, string> = { ...Object.fromEntries(LATIN1.map((n, i) => [n, String.fromCodePoint(0xa0 + i)])), ...SYMBOLS }
const decode = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]*);/gi, (m, e: string) => {
  if (e[0] !== '#') return (Object.hasOwn(EXACT, e) ? EXACT[e] : undefined) ?? NAMED[e.toLowerCase()] ?? m
  const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
})
// Attributes read in order, each quoted value consumed whole: an href= inside another attribute's value is that value
const ATTR = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
const attr = (attrs: string, name: string) => {
  for (const m of attrs.matchAll(ATTR)) if (m[1]!.toLowerCase() === name) return decode(m[2] ?? m[3] ?? m[4] ?? '')
  return undefined
}
// Trailing spaces and tabs, found by a scan back from the end: a regex anchored at $ is quadratic on a long run
const blank = (c: string | undefined) => c === ' ' || c === '\t'
const trimEnd = (s: string) => { let i = s.length; while (blank(s[i - 1])) i--; return s.slice(0, i) }
const newlines = (s: string) => { let i = s.length; while (s[i - 1] === '\n') i--; return s.length - i }

/** A view's HTML as plain text: blocks as paragraphs, lists marked, links with their address. @internal */
export function htmlToText(html: string, site?: string): string {
  // A link's address as a reader can follow it: a relative one against the site's URL, when it's known (#2237)
  const address = (href: string) => { try { return site && !/^[a-z][\w+.-]*:/i.test(href) ? new URL(href, site).href : href } catch { return href } }
  let out = ''
  let pending = 0 // line breaks owed before the next text: 1 a new line, 2 a blank line
  let skip = 0
  let pre = 0
  let cell = 0
  const lists: { ordered: boolean; n: number }[] = []
  const links: { href?: string; start: number }[] = []
  const flush = () => {
    if (pending && out) { out = trimEnd(out); out += '\n'.repeat(Math.max(0, pending - newlines(out))) }
    pending = 0
  }
  const emit = (text: string) => {
    flush()
    if (!pre && (!out || out.endsWith('\n'))) text = text.trimStart()
    out += text
  }
  const block = (n: number) => { pending = Math.max(pending, n) }
  // <ol start> and <li value>: a whole number, else the default. ponytail: <ol reversed> counts up still
  const whole = (v: string | undefined, or: number) => (v !== undefined && /^\s*[-+]?\d+\s*$/.test(v) ? parseInt(v, 10) : or)
  const re = /<!--[\s\S]*?-->|<!\w[^>]*>|<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>|([^<]+)/g
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const [, close, rawTag, attrs = '', text] = m
    if (text !== undefined) {
      if (skip) continue
      const t = decode(text)
      if (pre) emit(t)
      else if (t.trim() || (out && !out.endsWith('\n') && !out.endsWith(' '))) emit(t.replace(/\s+/g, ' '))
      continue
    }
    if (!rawTag) continue // a comment or a doctype
    const tag = rawTag.toLowerCase()
    if (SKIP.has(tag)) { skip = Math.max(0, skip + (close ? -1 : 1)); continue }
    if (skip) continue
    if (!close) {
      if (tag === 'br') { flush(); out = trimEnd(out) + '\n' }
      else if (tag === 'hr') { block(2); emit('---'); block(2) }
      // apart from what's beside it (#2237)
      else if (tag === 'img') { const alt = attr(attrs, 'alt')?.replace(/\s+/g, ' ').trim(); if (alt) emit(`${out && !/[\s]$/.test(out) ? ' ' : ''}${alt} `) }
      else if (tag === 'a') links.push({ href: attr(attrs, 'href'), start: out.length })
      else if (tag === 'ul' || tag === 'ol') { block(lists.length ? 1 : 2); lists.push({ ordered: tag === 'ol', n: tag === 'ol' ? whole(attr(attrs, 'start'), 1) - 1 : 0 }) }
      else if (tag === 'li') {
        block(1)
        const list = lists.at(-1)
        if (list?.ordered) list.n = whole(attr(attrs, 'value'), list.n + 1) - 1 // <li value> numbers it, and the ones after
        // a nested list indented, two spaces a level (#2237)
        flush()
        out += '  '.repeat(Math.max(0, lists.length - 1))
        emit(list?.ordered ? `${++list.n}. ` : '- ')
      }
      else if (tag === 'tr') { block(1); cell = 0 }
      else if (tag === 'td' || tag === 'th') { if (cell++) { flush(); out = trimEnd(out) + '\t' } }
      else if (tag === 'pre') { block(2); pre++ }
      else if (tag === 'option' || tag === 'summary') block(1) // each on its line (#2237)
      else if (BLOCK.has(tag)) block(2)
      continue
    }
    if (tag === 'a') {
      const link = links.pop()
      const shown = link ? out.slice(link.start).trim() : ''
      const href = link?.href
      if (href && !href.startsWith('#') && shown !== href && `mailto:${shown}` !== href) out = trimEnd(out) + ` (${address(href)})`
    } else if (tag === 'h1' || tag === 'h2') {
      const line = out.slice(out.lastIndexOf('\n') + 1).trimEnd()
      if (line) out = out.trimEnd() + '\n' + (tag === 'h1' ? '=' : '-').repeat([...line].length)
      block(2)
    } else if (tag === 'pre') { pre = Math.max(0, pre - 1); block(2) }
    else if (tag === 'ul' || tag === 'ol') { lists.pop(); block(lists.length ? 1 : 2) }
    else if (tag === 'li' || tag === 'tr' || tag === 'option' || tag === 'summary') block(1)
    else if (BLOCK.has(tag)) block(2)
  }
  out = out.split('\n').map(trimEnd).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return out ? out + '\n' : ''
}

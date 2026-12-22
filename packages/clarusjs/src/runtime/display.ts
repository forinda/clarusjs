// What a text hole shows, shared by the server (escape() in html.ts) and the browser (text() in dom.ts). Its own module:
// importing it brings in nothing else (attrs.ts' top-level tables would stay in every island's bundle).

/**
 * What `{{ value }}` shows (Vue's rule): nothing for null and undefined; an array, a plain object, a Map or a Set as JSON
 * indented by 2 (a Map's keys as `key =>`, a Set as its values); anything else, a Date or an object with its own
 * toString() included, as String() gives it. The server and the browser show the same.
 * @internal Templates call it through escape() and text().
 */
export function display(value: unknown): string {
  const t = (value as { toString?: unknown } | null)?.toString
  if (value == null) return ''
  if (typeof value == 'object' && (Array.isArray(value) || !t || t == {}.toString)) {
    // A Map's keys that print alike (1 and '1') keep both entries, the later one numbered. What JSON can't show (a
    // cycle, a BigInt, a toJSON() giving undefined) is shown as String() gives it, as before (#1311 review).
    try {
      return JSON.stringify(value, (_, v) => v instanceof Map ? { [`Map(${v.size})`]: [...v].reduce((o, [k, x], i) => (o[`${k}${`${k} =>` in o ? ` #${i}` : ''} =>`] = x, o), {} as Record<string, unknown>) } : v instanceof Set ? { [`Set(${v.size})`]: [...v] } : v, 2) ?? String(value)
    } catch {}
  }
  return String(value)
}

/**
 * A @for row's track key as its marker writes it (`<!--[r:KEY-->`, #1753), shared by the server and the browser: `%`,
 * `-`, the characters markup needs (`<>&"'`), and CR and NUL (HTML parsing turns them into LF and U+FFFD) written `%`
 * and their hex code, so nothing in it can end the comment (a comment ends only at `--`) or, inside an element whose
 * text isn't parsed for comments (`<noscript>`, `<textarea>`, `<title>`), end that element, and the browser reads the
 * marker as written; two keys never write the same (no code is the start of another). Total, unlike encodeURIComponent, which throws on a lone surrogate.
 * @internal
 */
export const rowKey = (key: unknown) => String(key).replace(/[%\-<>&"'\r\0]/g, (c) => '%' + c.charCodeAt(0).toString(16))

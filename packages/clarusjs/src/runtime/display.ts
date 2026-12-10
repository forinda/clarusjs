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
  return value == null ? '' : typeof value == 'object' && (Array.isArray(value) || !t || t == {}.toString)
    ? JSON.stringify(value, (_, v) => v instanceof Map ? { [`Map(${v.size})`]: Object.fromEntries([...v].map(([k, x]) => [k + ' =>', x])) } : v instanceof Set ? { [`Set(${v.size})`]: [...v] } : v, 2)
    : String(value)
}

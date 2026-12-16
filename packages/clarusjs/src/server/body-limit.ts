// The most a request body may hold, shared by the Node servers and the handler (#1619). Runtime-neutral: no node: imports.

/**
 * $BODY_LIMIT bytes (wins, so a deploy can change it without a rebuild), else the `api.bodyLimit` option, else 1 MB.
 * Read once, when a server starts: a value that isn't a positive whole number (0 would refuse every body; 1.5MB, -5)
 * throws, naming it, rather than quietly becoming 1 MB. @internal
 */
export function bodyLimit(value = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.BODY_LIMIT, option?: number): number {
  const text = value?.trim()
  if (text) {
    if (!/^\d+$/.test(text) || !Number(text)) throw new Error(`BODY_LIMIT must be a positive whole number of bytes, got "${value}"`)
    return Number(text)
  }
  if (option === undefined) return 1024 * 1024
  if (!Number.isSafeInteger(option) || option <= 0) throw new Error(`api.bodyLimit must be a positive whole number of bytes, got ${option}`)
  return option
}

/** Where the handler leaves the site's limit for a defineHandler() without its own: on the endpoint context. @internal */
export const SITE_LIMIT = Symbol.for('clarusjs.site-body-limit')

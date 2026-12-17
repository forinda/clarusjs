// Per-route rendering modes: when each route renders. 'static' at build (the default), 'server' per request,
// 'client' in the browser (the server sends a shell; the router renders the page from its data).
import type { Routes } from '../runtime/navigation.ts'

export type Mode = 'static' | 'server' | 'client'

// The folders above a route: '/a/b/c' → '/a' | '/a/b'.
type Parents<R extends string, Above extends string = ''> = R extends `/${infer Head}/${infer Rest}` ? `${Above}/${Head}` | Parents<`/${Rest}`, `${Above}/${Head}`> : never
type Known = keyof Routes & string
/**
 * A route pattern: `'/about'` is that route, `'/docs/*'` is /docs and every route under it, `'/*'` every route; `*`
 * only as the last segment. Editors offer the project's routes and their folders once `clarusjs check` has written
 * .clarusjs/routes.d.ts; any pattern starting with `/` is accepted (a route added since is checked at build).
 * @stability stable
 * @see https://clarusjs.com/guide/rendering-modes
 */
export type RoutePattern = '/*' | Known | `${Parents<Known> | Exclude<Known, '/'>}/*` | (`/${string}` & {})
/**
 * When each route renders, by route pattern: `{ '/account/*': 'server', '/app/*': 'client' }`. `'static'`: prerendered
 * at build (the default). `'server'`: rendered for each request. `'client'`: rendered in the browser from its data.
 * @stability stable
 * @see https://clarusjs.com/guide/rendering-modes
 */
export type ModeTable = { [pattern in RoutePattern]?: Mode }

const MODES = ['static', 'server', 'client']

/** Throws on an unknown mode or a malformed pattern, naming it. */
// Takes any strings: a config written in JavaScript isn't type-checked, so an unknown mode is caught here.
export function checkModes(table: Record<string, string | undefined>): void {
  for (const [pattern, mode] of Object.entries(table)) {
    checkPattern(pattern)
    if (!MODES.includes(mode as string)) throw new Error(`clarusjs: routes['${pattern}'] is "${mode}"; use 'static', 'server' or 'client'`)
  }
}

/** Throws on a malformed route pattern; `what` names where it is ('layouts[0].include pattern'). Takes anything (a JavaScript config). */
export function checkPattern(pattern: unknown, what = 'route pattern'): void {
  if (typeof pattern !== 'string' || !pattern.startsWith('/')) throw new Error(`clarusjs: ${what} ${JSON.stringify(pattern)} must start with /`)
  if (pattern.slice(0, -1).includes('*') || (pattern.endsWith('*') && !pattern.endsWith('/*'))) {
    throw new Error(`clarusjs: ${what} "${pattern}" may only use * as its last segment`)
  }
}

/** A route pattern: '/about' is that route; '/docs/*' is /docs and every route under it ('/*': all). */
export function routeMatches(route: string, pattern: string): boolean {
  const folder = pattern.endsWith('/*') ? pattern.slice(0, -2) : undefined
  return folder !== undefined ? route === (folder || '/') || route.startsWith(`${folder}/`) : route === pattern
}

/** The mode of a route (as its file names it, e.g. '/account/[id]'): the most specific matching pattern wins. */
export function modeFor(route: string, table: ModeTable): Mode {
  let best: { length: number; mode: Mode } | undefined
  for (const [pattern, mode] of Object.entries(table)) {
    const folder = pattern.endsWith('/*') ? pattern.slice(0, -2) : undefined
    const hit = routeMatches(route, pattern)
    // An exact pattern beats a folder of the same length.
    const length = folder !== undefined ? folder.length : pattern.length + 0.5
    if (hit && (!best || length > best.length)) best = { length, mode: mode as Mode }
  }
  return best?.mode ?? 'static'
}

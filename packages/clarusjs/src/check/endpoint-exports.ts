// An endpoint module's methods, read from its source without running it (#854, #1594): its value exports by exported
// name, as the server answers them (not export { GET as limit }, nor a type-only export, which is erased).

import { TS } from '../compiler/strip-types.ts'

// fallback (#896): the handler for every method the module doesn't export
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'fallback']
type Pattern = { type: string; name?: string; properties?: { type: string; value?: Pattern; argument?: Pattern }[]; elements?: (Pattern | null)[]; argument?: Pattern; left?: Pattern }
type Export = { type: string; exportKind?: string; declaration?: { id?: { name: string }; declarations?: { id: Pattern }[] } | null; specifiers?: { exportKind?: string; exported: { name?: string; value?: string } }[] }

// The names a declaration binds: GET, or each one in { GET, POST: post } (GET, post), [PUT], ...rest and defaults.
const bound = (p: Pattern | null | undefined): string[] => (!p ? [] : p.type === 'Identifier' ? [p.name!]
  : [...(p.properties ?? []).map((q) => q.value ?? q.argument), ...(p.elements ?? []), p.argument, p.left].flatMap(bound))

/** Whether a module imports from `from` (named, default or namespace; not a comment or a string); false when it doesn't parse. */
export function importsFrom(source: string, from: string): boolean {
  try { return (TS.parse(source, { ecmaVersion: 'latest', sourceType: 'module' } as never) as unknown as { body: { type: string; source?: { value: string } }[] }).body.some((n) => n.type === 'ImportDeclaration' && n.source?.value === from) } catch { return false }
}

/** The HTTP methods a module exports a handler for, in source order; null when it doesn't parse or has export *. */
export function exportedMethods(source: string): string[] | null {
  return exportedNames(source)?.filter((x) => METHODS.includes(x)) ?? null
}

/** Whether an endpoint module says `export const prerender = true` (#872): its GET is written into the build. */
export function prerenderedEndpoint(source: string): boolean {
  let body: Export[]
  try { body = (TS.parse(source, { ecmaVersion: 'latest', sourceType: 'module' } as never) as unknown as { body: Export[] }).body } catch { return false }
  return body.some((n) => n.type === 'ExportNamedDeclaration' && (n.declaration?.declarations as { id: Pattern; init?: { type: string; value?: unknown } | null }[] | undefined)
    ?.some((d) => d.id.type === 'Identifier' && d.id.name === 'prerender' && d.init?.type === 'Literal' && d.init.value === true))
}

/** The value names a module exports, in source order; null when it doesn't parse or has export * (#1819). */
export function exportedNames(source: string): string[] | null {
  let body: Export[]
  try { body = (TS.parse(source, { ecmaVersion: 'latest', sourceType: 'module' } as never) as unknown as { body: Export[] }).body } catch { return null }
  // export * may bring methods this file doesn't name: unknown, as for a file that doesn't parse.
  if (body.some((n) => n.type === 'ExportAllDeclaration')) return null
  return body.flatMap((n) => (n.type !== 'ExportNamedDeclaration' || n.exportKind === 'type' ? []
    : n.declaration ? (n.declaration.declarations?.flatMap((d) => bound(d.id)) ?? [n.declaration.id?.name])
    : (n.specifiers ?? []).filter((x) => x.exportKind !== 'type').map((x) => x.exported.name ?? x.exported.value)))
    .filter((x): x is string => typeof x === 'string')
}

/** Whether a module has a default export, read from its syntax (#2153 review); false when it doesn't parse. export * never brings one. */
export function exportsDefault(source: string): boolean {
  let body: Export[]
  try { body = (TS.parse(source, { ecmaVersion: 'latest', sourceType: 'module' } as never) as unknown as { body: Export[] }).body } catch { return false }
  return body.some((n) => n.type === 'ExportDefaultDeclaration' ||
    (n.type === 'ExportNamedDeclaration' && n.exportKind !== 'type' && (n.specifiers ?? []).some((x) => x.exportKind !== 'type' && (x.exported.name ?? x.exported.value) === 'default')))
}

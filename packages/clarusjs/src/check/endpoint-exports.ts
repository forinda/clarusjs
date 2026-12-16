// An endpoint module's methods, read from its source without running it (#854, #1594): its value exports by exported
// name, as the server answers them (not export { GET as limit }, nor a type-only export, which is erased).

import { TS } from '../compiler/strip-types.ts'

const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
type Export = { type: string; exportKind?: string; declaration?: { id?: { name: string }; declarations?: { id: { name?: string } }[] } | null; specifiers?: { exportKind?: string; exported: { name?: string; value?: string } }[] }

/** The HTTP methods a module exports a handler for, in source order; null when it doesn't parse or has export *. */
export function exportedMethods(source: string): string[] | null {
  let body: Export[]
  try { body = (TS.parse(source, { ecmaVersion: 'latest', sourceType: 'module' } as never) as unknown as { body: Export[] }).body } catch { return null }
  // export * may bring methods this file doesn't name: unknown, as for a file that doesn't parse.
  if (body.some((n) => n.type === 'ExportAllDeclaration')) return null
  return body.flatMap((n) => (n.type !== 'ExportNamedDeclaration' || n.exportKind === 'type' ? []
    : n.declaration ? (n.declaration.declarations?.map((d) => d.id.name) ?? [n.declaration.id?.name])
    : (n.specifiers ?? []).filter((x) => x.exportKind !== 'type').map((x) => x.exported.name ?? x.exported.value)))
    .filter((x): x is string => METHODS.includes(x!))
}

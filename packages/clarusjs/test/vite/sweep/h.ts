import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer, type InlineConfig } from 'vite'
import clarusjs from '../../../src/vite/plugin.ts'
export function app(files: Record<string, string>, prefix = 'clarusjs-probe-') {
  const root = mkdtempSync(resolve(tmpdir(), prefix))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
export async function build(root: string, options: Parameters<typeof clarusjs>[0] = {}, extra: InlineConfig = {}) {
  const warnings: string[] = []
  const logger = { info() {}, warn: (m: string) => warnings.push(m), warnOnce: (m: string) => warnings.push(m), error: (m: string) => warnings.push('ERR ' + m), clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs(options)], ...extra })).buildApp()
  return warnings
}
export const out = (root: string) => resolve(root, 'dist/client')
export const files = (root: string) => (readdirSync(out(root), { recursive: true }) as string[]).sort()
export const read = (root: string, f: string) => readFileSync(resolve(out(root), f), 'utf8')
export async function dev(root: string, options: Parameters<typeof clarusjs>[0] = {}, extra: InlineConfig = {}) {
  const server = await createServer({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs(options)], server: { port: 0 }, ...extra })
  await server.listen()
  const a = server.httpServer!.address()
  const origin = `http://localhost:${typeof a === 'object' && a ? a.port : 0}`
  return { server, origin, get: (p: string) => fetch(origin + p) }
}
export { existsSync }

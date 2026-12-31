// What the browser must never get: server-only modules in the client build, and secrets in the built site.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { escape } from '../runtime/html.ts'
import { real } from './shared.ts'

/**
 * clarusjs/server or /node, src/server/** and src/server.ts, *.server.ts, guards (+guard.ts), around hooks (+around.ts)
 * and loaders (*.load.ts).
 * ponytail: endpoints (other .ts under src/pages) aren't listed, as an island may import a helper kept there.
 */
export function serverOnly(id: string, root: string): string | undefined {
  const file = id.replace(/\?.*$/, '').replace(/\\/g, '/')
  if (/^clarusjs\/(server|node)(\/|$)/.test(file)) return file
  // The root and an id may name the same folder by different paths (a symlink, a Windows 8.3 short name): compare
  // their real paths then.
  let rel = relative(root, file).replace(/\\/g, '/')
  if (rel.startsWith('..')) rel = relative(real(root), real(file)).replace(/\\/g, '/')
  if (!rel.startsWith('..') && (rel.startsWith('src/server/') || /(\.server|\.load|\/\+guard|\/\+around|^src\/server)\.[cm]?[jt]s$/.test(rel))) return rel
  return undefined
}


export const serverOnlyMessage = (name: string, importer?: string) =>
  `clarusjs: ${name} is server-only, but browser code imports it${importer ? ` (${importer})` : ''}: use it in load(), an endpoint or <script server>`

// ponytail: secrets are found by name (KEY, SECRET, TOKEN, …) and length; one under another name isn't looked for.
const SECRET = /KEY|SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|CREDENTIAL|AUTH/i
const TEXT = /\.(html|js|mjs|json|css|txt|xml|svg|map|webmanifest)$/

/** Secret-named env values found in built files: "NAME (path)". */
export function secretsIn(dir: string, env: Record<string, string | undefined>, browserPrefixes: string[]): string[] {
  const secrets = Object.entries(env).filter((e): e is [string, string] => !!e[1] && e[1].length >= 8 && SECRET.test(e[0]) && !browserPrefixes.some((p) => e[0].startsWith(p)))
  if (!secrets.length) return []
  const found: string[] = []
  const walk = (folder: string): void => {
    for (const name of readdirSync(folder)) {
      const path = resolve(folder, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (TEXT.test(name)) {
        const text = readFileSync(path, 'utf8')
        for (const [key, value] of secrets) if (text.includes(value) || text.includes(escape(value))) found.push(`${key} (${relative(dir, path).split(sep).join('/')})`) // / on every platform, as the seal names files
      }
    }
  }
  walk(dir)
  return found
}

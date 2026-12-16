// The plugin's `pages` and `api.dirs` options (#1620), checked and resolved into the one folder list (server/folders.ts).
import { posix } from 'node:path'
import { PAGES, type Folder } from '../server/folders.ts'
import type { ClarusOptions } from './options.ts'

const where = (key: string, i: number) => `clarusjs: ${key}[${i}]`

/** The route folders the options name, page folders first; throws on one that can't be routed. */
export function resolveFolders(options: Pick<ClarusOptions, 'pages' | 'api'>): Folder[] {
  if (options.pages && !options.pages.length) throw new Error('clarusjs: pages: at least one folder (the default is [{ dir: \'src/pages\' }])')
  const entries: [string, number, { dir: string; prefix?: string; bodyLimit?: number }, boolean][] = [
    ...(options.pages ?? PAGES).map((f, i): [string, number, typeof f, boolean] => ['pages', i, f, false]),
    ...(options.api?.dirs ?? []).map((f, i): [string, number, typeof f, boolean] => ['api.dirs', i, f, true]),
  ]
  const out: Folder[] = []
  for (const [key, i, entry, api] of entries) {
    const raw = String(entry?.dir ?? '').replace(/\\/g, '/')
    const dir = posix.normalize(raw).replace(/^\.\//, '').replace(/\/+$/, '')
    if (!raw || !dir || raw.startsWith('/') || /^[a-z]:/i.test(raw) || dir === '.' || dir === '..' || dir.startsWith('../')) throw new Error(`${where(key, i)}.dir: "${raw}" must be a folder inside the app root, such as 'src/pages'`)
    // The folder name goes into import.meta.glob patterns: glob syntax ([ ] * ? { } ! …) would match other folders.
    if (!/^[\w.@~/-]+$/.test(dir)) throw new Error(`${where(key, i)}.dir: "${raw}": letters, digits and . _ - @ ~ / only`)
    const prefix = (entry.prefix ?? '').replace(/\/+$/, '')
    // . and .. segments are dropped from a request's URL, so a route under them could never be reached.
    if (prefix && (!/^(\/[A-Za-z0-9._~-]+)+$/.test(prefix) || /\/\.\.?(?=\/|$)/.test(prefix))) throw new Error(`${where(key, i)}.prefix "${entry.prefix}": a path such as '/api', without parameters`)
    if (entry.bodyLimit !== undefined && !(Number.isSafeInteger(entry.bodyLimit) && entry.bodyLimit > 0)) throw new Error(`${where(key, i)}.bodyLimit: a whole number of bytes above 0, not ${entry.bodyLimit}`)
    const other = out.find((f) => f.dir === dir || dir.startsWith(`${f.dir}/`) || f.dir.startsWith(`${dir}/`))
    if (other) throw new Error(`clarusjs: the route folders ${other.dir} and ${dir} overlap: give each its own folder`)
    out.push({ dir, prefix, ...(api ? { api: true as const } : {}), ...(entry.bodyLimit !== undefined ? { bodyLimit: entry.bodyLimit } : {}) })
  }
  return out
}

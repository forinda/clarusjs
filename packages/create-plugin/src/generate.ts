// Writes a plugin package from templates/: placeholders filled, the blocks of the kinds not chosen cut.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export type Kind = 'hooks' | 'adapter' | 'both'

const templates = fileURLToPath(new URL('../templates', import.meta.url))
const own = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { devDependencies: Record<string, string> }

// npm's rule for new package names: lowercase, URL-safe, optionally scoped (~ is refused for new packages).
const NAME = /^(@[a-z0-9-][a-z0-9-._]*\/)?[a-z0-9-][a-z0-9-._]*$/
// Words a function can't be named (the generated `export function <name>`).
const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof let new null return static super switch this throw true try typeof var void while with yield await implements interface package private protected public'.split(' '))

/** The function a plugin's package exports: its name's last part, without clarusjs-, in camelCase. */
export function functionName(name: string): string {
  const last = name.split('/').pop()!.replace(/^clarusjs-/, '')
  const id = last.replace(/[-._]+(\w?)/g, (_, c: string) => c.toUpperCase()).replace(/^\d/, '_$&') || 'plugin'
  return RESERVED.has(id) ? `${id}Plugin` : id
}

/** Write a plugin package into `dir` (made if missing, refused if not empty); returns the files written. */
export async function generate(dir: string, { name, kind, clarusjsVersion }: { name: string; kind: Kind; clarusjsVersion: string }): Promise<string[]> {
  if (!NAME.test(name) || name.length > 214) throw new Error(`clarusjs: '${name}' is not a valid package name: lowercase letters, digits and - . _, optionally @scope/`)
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`clarusjs: ${dir} isn't empty: pick a new folder`)
  const [major, minor] = clarusjsVersion.split('.')
  const values: Record<string, string> = {
    __NAME__: name, __ID__: functionName(name), __CLARUSJS__: `^${major}.${minor}.0`,
    __VITE__: own.devDependencies.vite!, __VITEST__: own.devDependencies.vitest!,
    __TYPESCRIPT__: own.devDependencies.typescript!, __TYPES_NODE__: own.devDependencies['@types/node']!,
  }
  const keep = (k: string) => kind === 'both' || k === kind
  const written: string[] = []
  for (const file of readdirSync(templates, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/')).sort()) {
    const from = resolve(templates, file)
    if (!statSync(from).isFile()) continue
    const text = readFileSync(from, 'utf8')
    const lines: string[] = []
    let cut = false
    for (const line of text.split('\n')) {
      const start = /^\s*\/\/ @kind (\w+)\s*$/.exec(line)
      if (start) { cut = !keep(start[1]!); continue }
      if (/^\s*\/\/ @end\s*$/.test(line)) { cut = false; continue }
      if (!cut) lines.push(line)
    }
    const out = file === 'gitignore' ? '.gitignore' : file // npm leaves .gitignore out of a published package
    const target = resolve(dir, out)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, lines.join('\n').replace(/__[A-Z_]+__/g, (m) => values[m] ?? m))
    written.push(out)
  }
  return written
}

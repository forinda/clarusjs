// Writes a plugin package from templates/: placeholders filled, the blocks of the kinds not chosen cut.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** clarusjs's peer range for vite: a generated plugin's too (a test keeps them equal, #2247). */
export const USAGE = 'pnpm create @clarusjs/plugin <name> [--kind hooks,adapter,provide,env | all]'
/** The command line (#2249): --help and --version first; --kind's value; one name, never a flag. */
export function parseArgs(argv: string[]): { help?: true; version?: true; name?: string; kind?: string } {
  if (argv.some((a) => a === '-h' || a === '--help')) return { help: true }
  if (argv.some((a) => a === '-v' || a === '--version')) return { version: true }
  const rest = [...argv]
  const flag = rest.indexOf('--kind')
  const kind = flag >= 0 ? rest.splice(flag, 2)[1] : undefined
  const unknown = rest.find((a) => a.startsWith('-'))
  if (unknown) throw new Error(`clarusjs: unknown option ${unknown}. Usage: ${USAGE}`)
  if (rest.length > 1) throw new Error(`clarusjs: one name, not ${rest.length} (${rest.join(', ')})`)
  return { ...(rest[0] ? { name: rest[0] } : {}), ...(kind !== undefined ? { kind } : {}) }
}

export const VITE_PEER = '^8.0.0'

export type Kind = 'hooks' | 'adapter' | 'provide' | 'env'
export const KINDS: Kind[] = ['hooks', 'adapter', 'provide', 'env']

/** `hooks,env`, `both` (hooks and adapter) or `all` as the kinds a plugin has. */
export function parseKinds(text: string): Kind[] {
  if (text === 'all') return [...KINDS]
  if (text === 'both') return ['hooks', 'adapter']
  return text.split(',').map((k) => k.trim()).filter(Boolean).map((k) => {
    if (!KINDS.includes(k as Kind)) throw new Error(`clarusjs: unknown kind '${k}': ${KINDS.join(', ')}, both or all`)
    return k as Kind
  })
}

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

/** The plugin's env variable prefix: its function name in SCREAMING_SNAKE (`_9LIVES` keeps a name from starting with a digit). */
export function envName(name: string): string {
  return functionName(name).replace(/[A-Z]/g, '_$&').toUpperCase()
}

/**
 * A template with the blocks of kinds not chosen cut: a file starting `// @file-kind <kind>` (undefined when not
 * chosen), and `// @kind a b` … `// @end` blocks, kept when any of their kinds is chosen. Blocks nest. LF or CRLF.
 */
export function cut(text: string, keep: (kind: string) => boolean): string | undefined {
  const only = /^\/\/ @file-kind (\w+)\r?\n/.exec(text)
  if (only) { if (!keep(only[1]!)) return undefined; text = text.slice(only[0].length) }
  const lines: string[] = []
  const cuts: boolean[] = [] // one per open block: an inner block inside a cut one is cut too
  for (const line of text.split('\n')) {
    const start = /^\s*\/\/ @kind ([\w ]+?)\s*$/.exec(line)
    if (start) { cuts.push(cuts.at(-1) === true || !start[1]!.split(' ').some(keep)); continue }
    if (/^\s*\/\/ @end\s*$/.test(line)) { if (!cuts.length) throw new Error('// @end without // @kind'); cuts.pop(); continue }
    if (cuts.at(-1) !== true) lines.push(line)
  }
  if (cuts.length) throw new Error('unclosed // @kind block')
  return lines.join('\n')
}

/** Write a plugin package into `dir` (made if missing, refused if not empty); returns the files written. */
export async function generate(dir: string, { name, kinds, clarusjsVersion }: { name: string; kinds: Kind[]; clarusjsVersion: string }): Promise<string[]> {
  if (!NAME.test(name) || name.length > 214) throw new Error(`clarusjs: '${name}' is not a valid package name: lowercase letters, digits and - . _, optionally @scope/`)
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`clarusjs: ${dir} isn't empty: pick a new folder`)
  const [major, minor] = clarusjsVersion.split('.')
  const values: Record<string, string> = {
    __NAME__: name, __ID__: functionName(name), __ENV__: envName(name),
    __EXPORTS__: JSON.stringify({
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
      ...(kinds.includes('env') && { './env': { types: './dist/env.d.ts', default: './dist/env.js' } }),
    }, null, 2).replace(/\n/g, '\n  '),
    __CLARUSJS__: `^${major}.${minor}.0`,
    // the peer as clarusjs's own (#2247): a plugin works with every vite clarusjs does; its own tests use ours
    __VITE_PEER__: VITE_PEER, __VITE__: own.devDependencies.vite!, __VITEST__: own.devDependencies.vitest!,
    __TYPESCRIPT__: own.devDependencies.typescript!, __TYPES_NODE__: own.devDependencies['@types/node']!,
  }
  const keep = (k: string) => kinds.includes(k as Kind)
  const written: string[] = []
  for (const file of readdirSync(templates, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/')).sort()) {
    const from = resolve(templates, file)
    if (!statSync(from).isFile()) continue
    let text: string | undefined
    try { text = cut(readFileSync(from, 'utf8'), keep) } catch (e) { throw new Error(`clarusjs: templates/${file}: ${(e as Error).message}`) }
    if (text === undefined) continue
    const out = file === 'gitignore' ? '.gitignore' : file // npm leaves .gitignore out of a published package
    const target = resolve(dir, out)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, Object.entries(values).reduce((t, [k, v]) => t.replaceAll(k, v), text))
    written.push(out)
  }
  return written
}

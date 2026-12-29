// #864 P4: a component that reads a context without a default fails at render when nothing above it provides one.
// check follows component uses from each page and its layouts and warns at the use, in the page or layout, where a
// context someone below reads is provided by nothing around it. Silent wherever it can't tell.
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { kebabOf, type parse } from '../compiler/parse.ts'
import { contextKeyOrigin, providesIn, splitImports } from '../compiler/script.ts'
import { resolveAlias, type Alias } from '../vite/aliases.ts'

type Parsed = ReturnType<typeof parse>
/** Every key, as far as check can tell: a provider whose key it can't read (a typed key it can't follow). */
const ANY = '*'
// file: undefined for a component check can't follow (a package's): nothing below it is known, and its content may get anything.
type Use = { start: number; tag: string; file: string | undefined; around: (string | undefined)[] }

/**
 * Each missing context at a root (a page or a layout): where the use is in it and the message. `roots`: each page or
 * layout with the layouts around it (outermost first), all as real paths. `parsedOf`: a file's parse, undefined when
 * it doesn't parse (silent: compile reports it).
 */
export function missingContexts(root: string, roots: { file: string; around: string[] }[], parsedOf: (file: string) => Parsed | undefined, aliases: Alias[]): { file: string; start: number; message: string }[] {
  const uses = new Map<string, Use[] | undefined>()
  const usesOf = (file: string): Use[] | undefined => {
    if (!uses.has(file)) {
      const parsed = parsedOf(file)
      // ponytail: a component in a package isn't followed (nothing below it warns, and it provides everything)
      uses.set(file, parsed && componentUses(root, file, parsed, aliases))
    }
    return uses.get(file)
  }
  const ownProvides = (file: string): Set<string> => {
    const parsed = parsedOf(file)
    const out = new Set<string>()
    if (!parsed) return out.add(ANY)
    for (const [s, server] of [[parsed.script, false], [parsed.serverScript, true]] as const) {
      if (!s) continue
      // the compiler's own reading of provide() calls; one it refuses is compile's to report: anything, here
      try { for (const k of providesIn(splitImports(s.code, file, s.code, 0, server), file, s.code, 0)) out.add(typeof k === 'string' ? k : (k.key && keyName(file, s.code, k.key)) ?? ANY) } catch { out.add(ANY) }
    }
    return out
  }
  // What a component provides to the content it's given, at most: its own and every component's it renders.
  const deep = new Map<string, Set<string>>()
  const provides = (file: string | undefined): Set<string> => {
    if (file === undefined) return new Set([ANY])
    let out = deep.get(file)
    if (out) return out
    deep.set(file, (out = ownProvides(file)))
    const used = usesOf(file)
    if (!used) out.add(ANY)
    for (const u of used ?? []) for (const k of provides(u.file)) out.add(k)
    return out
  }
  // What a component needs from around it: the contexts it, or a component it renders, reads and nothing in between
  // provides; each with the component that reads it.
  const needs = new Map<string, Map<string, string>>()
  const requires = (file: string | undefined): Map<string, string> => {
    if (file === undefined) return new Map()
    let out = needs.get(file)
    if (out) return out
    needs.set(file, (out = new Map())) // a cycle needs nothing more
    const parsed = parsedOf(file)
    if (!parsed) return out
    for (const c of parsed.contexts) {
      const name = readName(file, parsed, c)
      if (c.default === undefined && !c.optional && name !== undefined) out.set(name, '')
    }
    const own = ownProvides(file)
    for (const [key, via] of missingAt(usesOf(file) ?? [], own)) if (!out.has(key)) out.set(key, via)
    return out
  }
  const missingAt = (list: Use[], around: Set<string>): Map<string, string> => {
    const out = new Map<string, string>()
    if (around.has(ANY)) return out
    for (const u of list) {
      const here = new Set(around)
      for (const f of u.around) for (const k of provides(f)) here.add(k)
      if (here.has(ANY)) continue
      for (const [key, via] of requires(u.file)) if (!here.has(key) && !out.has(key)) out.set(key, via || `<${kebab(u.tag)}>`)
    }
    return out
  }
  // #1749: a typed key's name, followed from the script to the module that makes it (contextKey('menu')); undefined
  // where check can't tell (a package's key, a re-export, a key built at run time).
  const keyName = (file: string, code: string, key: string): string | undefined => {
    const origin = /^[A-Za-z_$][\w$]*$/.test(key) ? contextKeyOrigin(code, key) : undefined // ponytail: not keys.menu
    if (!origin || 'name' in origin) return origin?.name
    const module = moduleFile(root, file, origin.from, aliases)
    let text: string | undefined
    try { text = module && readFileSync(module, 'utf8') } catch {} // unreadable: can't tell
    const there = text !== undefined ? contextKeyOrigin(text, origin.imported, true) : undefined
    return there && 'name' in there ? there.name : undefined // one step: a key made in the module it's imported from
  }
  const readName = (file: string, parsed: Parsed, c: Parsed['contexts'][number]): string | undefined => {
    if (!c.key) return c.name
    for (const s of [parsed.script, parsed.serverScript]) if (s) { const name = keyName(file, s.code, c.key); if (name !== undefined) return name }
    return undefined
  }
  const out: { file: string; start: number; message: string }[] = []
  const said = new Set<string>()
  for (const r of roots) {
    const around = new Set<string>()
    for (const l of r.around) for (const k of provides(l)) around.add(k)
    if (around.has(ANY)) continue
    const parsed = parsedOf(r.file)
    for (const c of parsed?.contexts ?? []) {
      const name = readName(r.file, parsed!, c)
      if (c.default !== undefined || c.optional || name === undefined || around.has(name) || said.has(`${r.file}:${c.start}:${name}`)) continue
      said.add(`${r.file}:${c.start}:${name}`)
      out.push({ file: r.file, start: c.start, message: `this reads context "${name}" and nothing around it provides it: render it inside a layout that calls provide('${name}', …), or give the read a default` })
    }
    for (const k of ownProvides(r.file)) around.add(k)
    for (const u of usesOf(r.file) ?? []) {
      const here = new Set(around)
      for (const f of u.around) for (const k of provides(f)) here.add(k)
      if (here.has(ANY)) continue
      for (const [key, via] of requires(u.file)) {
        if (here.has(key) || said.has(`${r.file}:${u.start}:${key}`)) continue
        said.add(`${r.file}:${u.start}:${key}`)
        out.push({ file: r.file, start: u.start, message: `<${kebab(u.tag)}> reads context "${key}"${via ? ` (through ${via})` : ''} and nothing around it here provides it: put it inside a component that calls provide('${key}', …), or give the read a default` })
      }
    }
  }
  return out
}

// A component's tag as written: kebab-case, whatever its import name (#2028), as the parser names it
const kebab = kebabOf

/** The components a file's template renders (its slot content's too), each with the components whose content it's in. */
function componentUses(root: string, file: string, parsed: Parsed, aliases: Alias[]): Use[] {
  const out: Use[] = []
  const walk = (v: unknown, around: (string | undefined)[]): void => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, around))
    if (!v || typeof v !== 'object') return
    const n = v as { type?: string; tag?: string; start?: number; attrs?: unknown }
    const imp = n.type === 'element' ? parsed.imports.find((i) => i.name === n.tag) : undefined
    let inside = around
    if (imp) {
      const target = componentFile(root, file, imp.from, aliases)
      out.push({ start: n.start ?? 0, tag: n.tag!, file: target, around })
      inside = [...around, target] // its content gets what it provides
    }
    for (const [k, x] of Object.entries(v)) if (k !== 'attrs' && x && typeof x === 'object') walk(x, inside)
  }
  walk(parsed.nodes, [])
  return out
}

function componentFile(root: string, file: string, from: string, aliases: Alias[]): string | undefined {
  const spec = from.replace(/\?.*$/, '')
  return spec.endsWith('.tscl') ? projectFile(root, file, spec, aliases) : undefined
}

function projectFile(root: string, file: string, spec: string, aliases: Alias[]): string | undefined {
  try {
    const found = spec.startsWith('.') ? resolve(dirname(file), spec) : spec.startsWith('/') ? resolve(root, spec.slice(1)) : resolveAlias(spec, aliases)
    return found ? realpathSync(found) : undefined
  } catch {
    return undefined
  }
}

/** A .ts or .js module of the project, written with its extension, without (./keys), or as a folder's index. */
function moduleFile(root: string, file: string, from: string, aliases: Alias[]): string | undefined {
  const spec = from.replace(/\?.*$/, '')
  // './keys.js' may mean keys.ts, as TypeScript reads it
  for (const path of [spec, ...['.ts', '.js', '/index.ts', '/index.js'].map((tail) => spec + tail), spec.replace(/\.js$/, '.ts')]) {
    const found = projectFile(root, file, path, aliases)
    if (found && /\.[cm]?[jt]s$/.test(found) && statSync(found, { throwIfNoEntry: false })?.isFile()) return found // a keys.ts folder isn't it
  }
  return undefined
}

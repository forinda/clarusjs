// #1110 stage 1: the ```ts and ```js code in the @example JSDoc of the published packages type-checks against their
// public entry points. Each example becomes a module: its imports stay at the top, the rest goes in a function body,
// and the public names it mentions without importing them are imported from the package's entry points (the entry
// that declares the documented export first). Examples are snippets: their relative imports (`./stores/cart.ts`) are
// not errors, nor the names PLACEHOLDERS leaves to the reader (`count`, `toast`). Any other undeclared name is, such as
// a misspelt export, and so is a wrong signature or option.
// Not run yet (stage 2).
import { readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import ts from 'typescript6' // TypeScript 7 has no JavaScript API yet
import { expect, test } from 'vitest'

const packagesDir = resolve(import.meta.dirname, '../..')
const slash = (p: string) => p.replace(/\\/g, '/')
/** Published packages with TypeScript sources and @example docs. */
const packages = ['clarusjs', 'content', 'ui-primitives']

/** The names each file's examples leave to the reader (the reader's own data and helpers), not imported or declared. */
const PLACEHOLDERS: Record<string, string[]> = {
  'clarusjs/src/compiler/errors.ts': ['file', 'report', 'source'],
  'clarusjs/src/compiler/index.ts': ['source'],
  'clarusjs/src/compiler/lint.ts': ['source'],
  'clarusjs/src/compiler/parse.ts': ['source'],
  'clarusjs/src/fetch/index.ts': ['body', 'file', 'id', 'Item', 'page', 'percent', 'Row', 'rows', 'sent', 'signedUrl', 'title', 'toast', 'User'],
  'clarusjs/src/runtime/env.ts': ['tick'],
  'clarusjs/src/runtime/navigation.ts': ['analytics', 'confirmLeave', 'dirty', 'input', 'post', 'report', 'signedIn'],
  'clarusjs/src/runtime/signals.ts': ['count', 'delay', 'first', 'last', 'log', 'page', 'query', 'tick', 'width'],
  'clarusjs/src/server/endpoint.ts': ['rename'],
  'clarusjs/src/server/handler.ts': ['db', 'isAdmin', 'listItemsFor', 'save', 'Sentry', 'sessions', 'userFrom'],
  'clarusjs/src/server/views.ts': ['getWidgets'],
}
/** "Cannot find name 'x'" (2304, 2552 with a suggestion, 18004 as `{ x }`) for one of the file's PLACEHOLDERS. */
const placeholder = (d: ts.Diagnostic, where: string) => [2304, 2552, 18004].includes(d.code)
  && (PLACEHOLDERS[where.split(':')[0]!] ?? []).includes(/'([^']+)'/.exec(ts.flattenDiagnosticMessageText(d.messageText, '\n'))?.[1] ?? '')
/** A relative import of the reader's own file. */
const relativeImport = (d: ts.Diagnostic) => (d.code === 2307 || d.code === 2792) && /'\.\.?\//.test(ts.flattenDiagnosticMessageText(d.messageText, '\n'))

type Example = { where: string; dir: string; lang: 'ts' | 'js'; code: string }

/** Every ```ts / ```js fence inside an @example of a package's src (not its tests' fixtures). */
function examples(pkg: string): Example[] {
  const dir = slash(resolve(packagesDir, pkg))
  const out: Example[] = []
  for (const name of readdirSync(resolve(dir, 'src'), { recursive: true, encoding: 'utf8' })) {
    if (!name.endsWith('.ts') || name.endsWith('.d.ts')) continue
    const file = resolve(dir, 'src', name)
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n') // a checkout with CRLF line endings
    for (const doc of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
      const lines = doc[0].split('\n').map((l) => l.replace(/^\s*\/?\*{1,2}\/?(?: ?)/, ''))
      const body = lines.join('\n')
      for (const ex of body.matchAll(/@example\b([\s\S]*?)(?=\n@\w|$)/g)) {
        for (const fence of ex[1]!.matchAll(/```(ts|typescript|js|javascript)\n([\s\S]*?)```/g)) {
          const line = text.slice(0, doc.index! + doc[0].indexOf(fence[2]!.split('\n')[0]!)).split('\n').length
          out.push({ where: `${pkg}/${slash(relative(dir, file))}:${line}`, dir, lang: fence[1]!.startsWith('t') ? 'ts' : 'js', code: fence[2]! })
        }
      }
    }
  }
  return out
}

const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: ['node'], strict: true, noImplicitAny: false,
  skipLibCheck: true, allowImportingTsExtensions: true, allowJs: true, checkJs: true, noEmit: true,
}

/** Public names → the entry point to import them from, per package directory (documented file's entry first). */
function publicNames(dirs: string[]) {
  const roots: { dir: string; entry: string; file: string }[] = []
  for (const dir of dirs) {
    const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
    for (const [key, path] of Object.entries(pkg.exports as Record<string, string>)) {
      if (key.includes('*')) continue
      roots.push({ dir, entry: pkg.name + key.slice(1), file: slash(resolve(dir, path)) })
    }
    if (pkg.name === '@clarusjs/ui-primitives') { // `./*.js` → each behaviour's own file
      for (const f of readdirSync(resolve(dir, 'src'))) if (f.endsWith('.ts') && f !== 'index.ts') roots.push({ dir, entry: `${pkg.name}/${f.replace(/\.ts$/, '.js')}`, file: slash(resolve(dir, 'src', f)) })
    }
  }
  const program = ts.createProgram(roots.map((r) => r.file), options)
  const checker = program.getTypeChecker()
  const out = new Map<string, Map<string, { entry: string; file: string }[]>>()
  for (const r of roots) {
    const names = out.get(r.dir) ?? new Map<string, { entry: string; file: string }[]>()
    out.set(r.dir, names)
    const sym = checker.getSymbolAtLocation(program.getSourceFile(r.file)!)
    for (const ex of sym ? checker.getExportsOfModule(sym) : []) {
      if (ex.name === 'default') continue
      const target = ex.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(ex) : ex
      const file = slash(target.declarations?.[0]?.getSourceFile().fileName ?? '')
      names.set(ex.name, [...(names.get(ex.name) ?? []), { entry: r.entry, file }])
    }
  }
  return { names: out, program }
}

/** Each example as a module: "where: message" for every diagnostic but a placeholder or a relative import. */
function check(list: Example[]): string[] {
  const { names, program: entries } = publicNames([...new Set(list.map((e) => e.dir))])
  const files = new Map<string, { text: string; where: string; source: string }>()
  list.forEach((ex, i) => {
    // Top level: imports and `declare module` blocks (an app's augmentation, seen by the other examples as by its code).
    const top: string[] = []
    const rest: string[] = []
    let inModule = false
    for (const l of ex.code.split('\n')) {
      if (/^declare module\b/.test(l)) inModule = true
      if (inModule || /^import\b/.test(l)) top.push(l)
      else rest.push(l.replace(/^export (default )?/, ''))
      if (inModule && /^}/.test(l)) inModule = false
    }
    const imports = top.filter((l) => /^import\b/.test(l))
    const bound = new Set(imports.flatMap((l) => [...l.replace(/\bfrom\s*['"].*$/, '').matchAll(/[A-Za-z_$][\w$]*/g)].map((m) => m[0])))
    const source = slash(resolve(packagesDir, ex.where.split(':')[0]!))
    const add: string[] = []
    for (const [name, at] of names.get(ex.dir) ?? []) {
      if (bound.has(name) || !new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(rest.join('\n'))) continue
      const pick = at.find((a) => a.file === source) ?? at[0]!
      add.push(`import { ${name} } from '${pick.entry}'`)
    }
    const text = [...top, ...add, `export async function __cl_example() {`, ...rest, `}`, ''].join('\n')
    files.set(slash(resolve(ex.dir, `__cl_example_${i}.${ex.lang}`)), { text, where: ex.where, source: ex.code })
  })
  const host = ts.createCompilerHost(options)
  const { fileExists, readFile } = host
  host.fileExists = (f) => files.has(slash(f)) || fileExists(f)
  host.readFile = (f) => files.get(slash(f))?.text ?? readFile(f)
  const program = ts.createProgram([...files.keys()], options, host, entries) // reuses the entries' parsed files
  const out: string[] = []
  for (const [file, ex] of files) {
    for (const d of ts.getPreEmitDiagnostics(program, program.getSourceFile(file))) {
      if (d.file && slash(d.file.fileName) !== file) continue
      if (placeholder(d, ex.where) || relativeImport(d)) continue
      const line = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line : 0
      out.push(`${ex.where}: TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')} (example line: ${d.file?.text.split('\n')[line]?.trim()})`)
    }
  }
  return out
}

test('an example that misuses the API is reported', () => {
  const dir = slash(resolve(packagesDir, 'clarusjs'))
  const content = slash(resolve(packagesDir, 'content'))
  const broken = [
    { where: 'clarusjs/src/runtime/signals.ts:1', dir, lang: 'ts' as const, code: 'const n = state(1)\nn.set("one")\nn.push(2)' },
    { where: 'content/src/index.ts:159', dir: content, lang: 'ts' as const, code: "slugfy('Getting started!')" }, // for slugify
  ]
  const problems = check(broken)
  expect(problems.join('\n')).toMatch(/TS2345 .*"one"/) // a string for a number
  expect(problems.join('\n')).toMatch(/TS2339 .*'push'/) // no such method
  expect(problems.join('\n')).toMatch(/content\/src\/index\.ts:159: TS2304 .*'slugfy'/) // a misspelt export
  expect(problems).toHaveLength(3)
}, 60_000)

test('the @example code in the published packages type-checks against their public API', () => {
  const list = packages.flatMap(examples)
  expect(list.length).toBeGreaterThan(40)
  expect(check(list)).toEqual([])
}, 60_000)

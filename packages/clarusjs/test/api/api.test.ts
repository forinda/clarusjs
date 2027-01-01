// #1112: the public API, one file per published entry point, so a change to it shows in review. Each file lists the
// entry's exports (re-exports followed to their declarations), as declarations: signatures only, no JSDoc text, so a
// doc edit doesn't change it. Exports tagged @internal are left out. After a deliberate API change:
//   UPDATE=1 pnpm --filter clarusjs exec vitest run test/api/api.test.ts
// and review the diff. The declarations are emitted in memory from src/ (TypeScript 6's API; TypeScript 7 has no
// JavaScript API yet), not read from dist/: Windows CI doesn't build dist/, and dist.test.ts rebuilds it mid-run.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript6'
import { expect, test } from 'vitest'

const pkgDir = resolve(import.meta.dirname, '../..')
const update = process.env.UPDATE === '1'
const exportsMap = JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf8')).exports as Record<string, string>
const slash = (p: string) => p.replace(/\\/g, '/')

/** Every entry point's declarations, emitted in memory and read back as a program of .d.ts files. */
function declarations() {
  const entries = Object.entries(exportsMap).map(([entry, src]) => ({ entry, file: slash(resolve(pkgDir, src)) }))
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: ['node'], strict: true, skipLibCheck: true,
    allowImportingTsExtensions: true, declaration: true, emitDeclarationOnly: true, rootDir: slash(resolve(pkgDir, 'src')),
    outDir: slash(resolve(pkgDir, 'api-dist')), newLine: ts.NewLineKind.LineFeed,
  }
  const emitted = new Map<string, string>()
  ts.createProgram(entries.map((e) => e.file), options).emit(undefined, (name, text) => emitted.set(slash(name), text))
  const dts = (file: string) => options.outDir + file.slice(options.rootDir!.length).replace(/\.ts$/, '.d.ts')
  const host = ts.createCompilerHost(options)
  const { fileExists, readFile } = host
  host.fileExists = (f) => emitted.has(slash(f)) || fileExists(f)
  host.directoryExists = (d) => slash(d).startsWith(options.outDir!) || ts.sys.directoryExists(d)
  host.readFile = (f) => emitted.get(slash(f)) ?? readFile(f)
  const program = ts.createProgram(entries.map((e) => dts(e.file)), { ...options, noEmit: true }, host)
  return { program, entries: entries.map((e) => ({ entry: e.entry, sf: program.getSourceFile(dts(e.file))! })) }
}

const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed })
const internal = (decl: ts.Node) => ts.getJSDocCommentsAndTags(decl).some((d) => /@internal\b/.test(d.getText()))

/**
 * An entry's exports, sorted: `name` then each declaration (signatures, no comments). Then the types they reach that
 * the entry doesn't export (`PathOf` behind `Path`), transitively, once each, so a change to one shows too.
 */
function surface(program: ts.Program, sf: ts.SourceFile): string {
  const checker = program.getTypeChecker()
  const print = (d: ts.Declaration) => {
    const node = ts.isVariableDeclaration(d) ? d.parent.parent : d // `declare const x: T`, not `x: T`
    return printer.printNode(ts.EmitHint.Unspecified, node, d.getSourceFile())
  }
  const resolved = (s: ts.Symbol) => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s)
  const seen = new Set<ts.Symbol>()
  const reached: ts.Declaration[] = []
  const out: string[] = []
  for (const sym of checker.getExportsOfModule(checker.getSymbolAtLocation(sf)!).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const target = resolved(sym)
    const decls = target.declarations ?? []
    if (decls.some(internal)) continue
    seen.add(target)
    reached.push(...decls)
    out.push(`// ${sym.name}${target.name !== sym.name ? ` (declared as ${target.name})` : ''}\n${decls.map(print).join('\n')}`)
  }
  // The package's own named types, values (`typeof x`) and classes a printed declaration mentions; not lib or node types.
  const own = (d: ts.Node) => !program.isSourceFileDefaultLibrary(d.getSourceFile()) && !program.isSourceFileFromExternalLibrary(d.getSourceFile())
  const named = ts.SymbolFlags.Type & ~ts.SymbolFlags.TypeParameter | ts.SymbolFlags.Value
  const local: { name: string; text: string }[] = []
  const visit = (n: ts.Node): void => {
    const id = ts.isTypeReferenceNode(n) ? n.typeName : ts.isExpressionWithTypeArguments(n) ? n.expression
      : ts.isTypeQueryNode(n) ? n.exprName : ts.isImportTypeNode(n) ? n.qualifier : undefined
    const at = id && checker.getSymbolAtLocation(id)
    const s = at && resolved(at)
    if (s && !seen.has(s) && s.flags & named && s.declarations?.length && s.declarations.every(own) && !s.declarations.some(internal)) {
      seen.add(s)
      local.push({ name: s.name, text: s.declarations.map(print).join('\n') })
      s.declarations.forEach(visit)
    }
    ts.forEachChild(n, visit)
  }
  reached.forEach(visit)
  local.sort((a, b) => a.name.localeCompare(b.name, 'en') || a.text.localeCompare(b.text, 'en'))
  for (const l of local) out.push(`// ${l.name} (not exported here, reached from the exports above)\n${l.text}`)
  return out.join('\n\n') + '\n'
}

test('the public .d.ts of each entry point matches test/api/ (UPDATE=1 to refresh)', () => {
  const { program, entries } = declarations()
  const problems: string[] = []
  for (const { entry, sf } of entries) {
    const path = resolve(import.meta.dirname, `${entry === '.' ? 'index' : entry.slice(2).replace(/\//g, '-')}.d.ts.txt`)
    const actual = surface(program, sf)
    if (update) { writeFileSync(path, actual); continue }
    if (!existsSync(path)) { problems.push(`${path} is missing: run with UPDATE=1 to write it`); continue }
    expect(actual, `clarusjs/${entry.slice(2)}: run with UPDATE=1 if the change is deliberate`).toBe(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'))
  }
  expect(problems).toEqual([])
}, 60_000)

/** A program of in-memory .d.ts files, for the printer's own tests. */
function memory(files: Record<string, string>) {
  const options: ts.CompilerOptions = { noEmit: true, strict: true, types: [], lib: ['lib.es2023.d.ts'], moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext }
  const host = ts.createCompilerHost(options)
  const { fileExists, readFile } = host
  host.fileExists = (f) => slash(f) in files || fileExists(f)
  host.readFile = (f) => files[slash(f)] ?? readFile(f)
  host.directoryExists = (d) => slash(d) === '/m' || ts.sys.directoryExists(d)
  const program = ts.createProgram(['/m/index.d.ts'], options, host)
  return surface(program, program.getSourceFile('/m/index.d.ts')!)
}

test('the snapshot includes the unexported types an export reaches, once each, and nothing else', () => {
  const types = (pathOf: string) => [
    'type Prev = [never, 0]', `type PathOf<T> = ${pathOf}`, 'type Unused = 1', 'export type Leaf = string',
    'export type Path<T> = PathOf<T> | PathOf<T[]>', 'export type Deep = { p: Prev }', '',
  ].join('\n')
  const index = `export type { Leaf, Path } from './types'\nexport declare function f(x: import('./types').Deep): import('./types').Leaf\n`
  const a = memory({ '/m/index.d.ts': index, '/m/types.d.ts': types('keyof T') })
  const b = memory({ '/m/index.d.ts': index, '/m/types.d.ts': types('Exclude<keyof T, symbol>') })
  expect(a).not.toBe(b) // a change to PathOf, which only Path reaches, shows
  expect(a).toMatch(/type PathOf<T> = keyof T/)
  expect(a.match(/type PathOf/g)).toHaveLength(1)
  expect(a).toMatch(/type Deep = \{/) // through import('./types').Deep
  expect(a).toMatch(/type Prev = /) // transitively, through Deep
  expect(a).not.toMatch(/Unused/)
  expect(a.match(/type Leaf/g)).toHaveLength(1) // exported: printed once, as an export
})

// #1111: ahead of 1.0, each documented export (one whose JSDoc links the docs) says whether it's frozen: `@stability
// stable`, or `@stability experimental` (it may still change; the reference says so).
test('every documented export has a @stability tag: stable or experimental', () => {
  const { program, entries } = declarations()
  const checker = program.getTypeChecker()
  const missing: string[] = []
  for (const { entry, sf } of entries) {
    for (const sym of checker.getExportsOfModule(checker.getSymbolAtLocation(sf)!)) {
      const target = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym
      const decls = target.declarations ?? []
      if (decls.some(internal)) continue
      const docs = decls.flatMap((d) => ts.getJSDocCommentsAndTags(ts.isVariableDeclaration(d) ? d.parent.parent : d).map((j) => j.getText()))
      if (!docs.some((t) => /@see https:\/\/clarusjs\.com/.test(t))) continue
      if (!docs.some((t) => /@stability (stable|experimental)\b/.test(t))) missing.push(`clarusjs${entry.slice(1)}: ${sym.name}`)
    }
  }
  expect([...new Set(missing)].sort()).toEqual([])
}, 60_000)

// 1.0 freezes every public export, each entry point's (#1043): it's the first stable release, so what works ships
// stable, and experimental is for what comes after it. parse() and its syntax tree grow additively in 1.x (new node
// kinds and optional fields in a minor, never a change to an existing one). Only the compiler's component and icon
// helpers stay experimental, and what came after 1.0 and may still change: waitUntil() (#2162), its hosts' contexts;
// clarusjs/seo's schema() builder, its method names open to feedback.
test('1.0: every public export is stable but the compiler helpers', () => {
  const { program, entries } = declarations()
  const checker = program.getTypeChecker()
  const experimental: string[] = []
  for (const { entry, sf } of entries) {
    for (const sym of checker.getExportsOfModule(checker.getSymbolAtLocation(sf)!)) {
      const target = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym
      const decls = target.declarations ?? []
      if (decls.some(internal)) continue
      const docs = decls.flatMap((d) => ts.getJSDocCommentsAndTags(ts.isVariableDeclaration(d) ? d.parent.parent : d).map((j) => j.getText()))
      if (docs.some((t) => /@stability experimental\b/.test(t))) experimental.push(`${entry} ${sym.name}`)
    }
  }
  expect(experimental.sort()).toEqual([...['checkIcons', 'COMPONENT_DIRS', 'componentIndex', 'ComponentNames', 'IconModuleReader', 'IconResolver', 'Library', 'libraryNames', 'withLibraries'].map((n) => `./compiler ${n}`), './server waitUntil', './seo schema', './seo SchemaBuilder', './seo SchemaValue'].sort())
}, 60_000)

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

/** An entry's exports, sorted: `name` then each declaration (signatures, no comments). */
function surface(program: ts.Program, sf: ts.SourceFile): string {
  const checker = program.getTypeChecker()
  const out: string[] = []
  for (const sym of checker.getExportsOfModule(checker.getSymbolAtLocation(sf)!).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const target = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym
    const decls = target.declarations ?? []
    if (decls.some(internal)) continue
    const printed = decls.map((d) => {
      const node = ts.isVariableDeclaration(d) ? d.parent.parent : d // `declare const x: T`, not `x: T`
      return printer.printNode(ts.EmitHint.Unspecified, node, d.getSourceFile())
    })
    out.push(`// ${sym.name}${target.name !== sym.name ? ` (declared as ${target.name})` : ''}\n${printed.join('\n')}`)
  }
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

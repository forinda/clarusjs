// #2251: a server project (lib ES2023, no DOM, skipLibCheck off) can import the server entry points: their
// declarations name no DOM type (Element, HeadersInit, BodyInit), and clarusjs/node brings Node's types itself.
// Declarations are emitted in memory from src/, as api.test.ts does.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript6'
import { expect, test } from 'vitest'

const pkgDir = resolve(import.meta.dirname, '../..')
const slash = (p: string) => p.replace(/\\/g, '/')
const exportsMap = JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf8')).exports as Record<string, string>

function check(entries: string[], types: string[]): string[] {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: ['node'], strict: true, skipLibCheck: true,
    allowImportingTsExtensions: true, declaration: true, emitDeclarationOnly: true, rootDir: slash(resolve(pkgDir, 'src')),
    outDir: slash(resolve(pkgDir, 'api-dist')), newLine: ts.NewLineKind.LineFeed,
  }
  const files = entries.map((e) => slash(resolve(pkgDir, exportsMap[e]!)))
  const emitted = new Map<string, string>()
  ts.createProgram(files, options).emit(undefined, (name, text) => emitted.set(slash(name), text))
  const server: ts.CompilerOptions = { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.es2023.d.ts'], types, strict: true, skipLibCheck: false, noEmit: true }
  const host = ts.createCompilerHost(server)
  const { fileExists, readFile } = host
  host.fileExists = (f) => emitted.has(slash(f)) || fileExists(f)
  host.directoryExists = (d) => slash(d).startsWith(options.outDir!) || ts.sys.directoryExists(d)
  host.readFile = (f) => emitted.get(slash(f)) ?? readFile(f)
  const roots = files.map((f) => options.outDir + f.slice(options.rootDir!.length).replace(/\.ts$/, '.d.ts'))
  const program = ts.createProgram(roots, server, host)
  return ts.getPreEmitDiagnostics(program).filter((d) => d.file && slash(d.file.fileName).startsWith(options.outDir!)).map((d) => `${slash(d.file!.fileName).slice(options.outDir!.length + 1)}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`)
}

// clarusjs/testing isn't among them: its render() mounts a component in a document, so a test project has the DOM
test('clarusjs/server, /views, /seo, /vite, /plugin, /env and /manifest name no DOM type', () => {
  expect(check(['./server', './views', './seo', './vite', './plugin', './env', './manifest'], ['node'])).toEqual([])
}, 60_000)

test('clarusjs/node brings Node\'s types itself', () => {
  expect(check(['./node'], [])).toEqual([])
}, 60_000)

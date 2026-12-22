// Types in the playground (#1387): TypeScript's language service over the code `clarusjs check` type-checks (the
// compiler's generateTs), its answers mapped back to the source. Errors, hover and completions, in the script and in
// the template's expressions alike. Runs in a worker of its own (types.worker.ts): TypeScript is large.
import type TS from 'typescript6'
import { generateTolerant, generateTs, toSourceOffset, type Mapping } from '../../../clarusjs/src/check/generate.ts'

const FILE = 'src/pages/App.tscl' // as the preview compiles it: the page
const VIRTUAL = '/App.tscl.ts'
const HOLE = '__cl_complete' // stands where the cursor is while the code there is half typed
// Imports the playground can't read (it has no packages but clarusjs): their names are `any`, not an error. An
// import of clarusjs is an error only when its entry point doesn't exist (`clarusjs/froms`).
const IGNORED = new Set([2307, 2792])

export type TypeDiagnostic = { from: number; to: number; message: string }
export type TypeHover = { from: number; to: number; text: string }
export type TypeCompletion = { label: string; type: string }

/** The generated offset for a source offset: only in code copied as written (the script, an expression). */
function toVirtual(mappings: Mapping[], offset: number): number | null {
  for (const [v, length, s, exact] of mappings) if (exact && offset >= s && offset <= s + length) return v + (offset - s)
  return null
}

/** The source span of a generated one, or null in generated scaffolding. */
function toSource(mappings: Mapping[], start: number, length: number): { from: number; to: number } | null {
  const from = toSourceOffset(mappings, start)
  if (from === null) return null
  const m = mappings.find(([v, len]) => start >= v && start < v + Math.max(len, 1))!
  return { from, to: m[3] ? from + Math.max(1, Math.min(length, m[0] + m[1] - start)) : from + (m[4] ?? 1) }
}

const KINDS: Record<string, string> = {
  method: 'method', function: 'function', 'local function': 'function', property: 'property', getter: 'property', setter: 'property',
  let: 'variable', const: 'constant', var: 'variable', 'local var': 'variable', parameter: 'variable', class: 'class',
  interface: 'interface', type: 'type', enum: 'enum', keyword: 'keyword', module: 'namespace',
}

/**
 * `libs`: TypeScript's lib files, by name. `modules`: packages' files by path (`/node_modules/clarusjs/…`), from
 * bundle.ts's clarusjsDeclarations().
 */
export function createTypes(ts: typeof TS, libs: Record<string, string>, modules: Record<string, string> = {}) {
  const entries = modules['/node_modules/clarusjs/package.json'] ? Object.keys(JSON.parse(modules['/node_modules/clarusjs/package.json']).exports) : []
  const missing = (message: string) => {
    const name = /'(clarusjs(?:\/[^']*)?)'/.exec(message)?.[1]
    return name !== undefined && !entries.includes('.' + name.slice('clarusjs'.length))
  }
  let code = ''
  let mappings: Mapping[] = []
  let current: string | null = null // the source `code` is for
  let version = 0
  const options: TS.CompilerOptions = {
    strict: true,
    noImplicitAny: false, // scripts are JavaScript: untyped parameters are expected
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    noEmit: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
  }
  const text = (file: string) => (file === VIRTUAL ? code : modules[file] ?? libs[file.slice(file.lastIndexOf('/') + 1)])
  const host: TS.LanguageServiceHost = {
    getScriptFileNames: () => [VIRTUAL],
    getScriptVersion: (file) => (file === VIRTUAL ? String(version) : '0'),
    getScriptSnapshot: (file) => {
      const t = text(file)
      return t === undefined ? undefined : ts.ScriptSnapshot.fromString(t)
    },
    getCurrentDirectory: () => '/',
    getCompilationSettings: () => options,
    getDefaultLibFileName: () => '/lib.d.ts',
    fileExists: (file) => text(file) !== undefined,
    readFile: (file) => text(file),
  }
  const service = ts.createLanguageService(host, ts.createDocumentRegistry())

  // Generate for `source` (tolerating a half-typed file where asked); false if nothing could be generated.
  function use(source: string, tolerant = true): boolean {
    if (source === current) return true
    let result: ReturnType<typeof generateTs> | null = null
    try {
      result = tolerant ? generateTolerant(source, FILE).result : generateTs(source, FILE)
    } catch {}
    if (!result) return false
    code = result.code
    mappings = result.mappings
    current = source
    version++
    return true
  }

  return {
    diagnostics(source: string): TypeDiagnostic[] {
      if (!use(source)) return []
      return [...service.getSyntacticDiagnostics(VIRTUAL), ...service.getSemanticDiagnostics(VIRTUAL)].flatMap((d) => {
        const message = ts.flattenDiagnosticMessageText(d.messageText, '\n')
        if ((IGNORED.has(d.code) && !(entries.length && missing(message))) || d.start === undefined) return []
        const at = toSource(mappings, d.start, d.length ?? 1)
        return at ? [{ ...at, message }] : []
      })
    },
    hover(source: string, offset: number): TypeHover | null {
      if (!use(source)) return null
      const at = toVirtual(mappings, offset)
      const info = at === null ? undefined : service.getQuickInfoAtPosition(VIRTUAL, at)
      const span = info && toSource(mappings, info.textSpan.start, info.textSpan.length)
      if (!info || !span) return null
      const signature = ts.displayPartsToString(info.displayParts)
      if (signature === 'any') return null // a name TypeScript doesn't know (its error says so)
      const docs = ts.displayPartsToString(info.documentation)
      return { ...span, text: signature + (docs ? '\n\n' + docs : '') }
    },
    completions(source: string, offset: number): TypeCompletion[] | null {
      // As typed; else with a name standing at the cursor (`name.` alone doesn't parse).
      let at = use(source, false) ? toVirtual(mappings, offset) : null
      if (at === null && use(source.slice(0, offset) + HOLE + source.slice(offset), false)) at = toVirtual(mappings, offset)
      if (at === null) return null
      const list = service.getCompletionsAtPosition(VIRTUAL, at, {})
      if (!list) return null
      return list.entries
        .filter((e) => !e.name.startsWith('__cl') && e.name !== HOLE)
        .map((e) => ({ label: e.name, type: KINDS[e.kind] ?? 'variable' }))
    },
  }
}

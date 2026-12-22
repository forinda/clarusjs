// The preview frame's runtime as one script: runtime-entry.ts bundled with clarusjs/runtime. Used by the Vite plugin
// below (virtual:repl-runtime) and by the e2e tests, which build it the same way.
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript6'
import { build, type Plugin } from 'vite'
import { EDITOR_MODULES } from './prepare.ts'

const entry = fileURLToPath(new URL('./runtime-entry.ts', import.meta.url))

/** runtime-entry.ts and what it imports, as one minified ES module. */
export async function bundleReplRuntime(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, minify: true, lib: { entry, formats: ['es'], fileName: 'repl-runtime' }, rolldownOptions: { output: { codeSplitting: false } } },
  })
  const outputs = (Array.isArray(result) ? result : [result]) as { output: { type: string; code?: string }[] }[]
  return outputs[0]!.output.filter((o) => o.type === 'chunk').map((o) => o.code).join('\n')
}

// The editor, for code that imports it (prepare.ts's EDITOR_MODULES): one more script, posted to the frame only then.
// It carries ProseMirror and @clarusjs/editor; their clarusjs imports read the frame's runtime (one copy of signals,
// so an effect in the component tracks the editor's value).
const editorEntry = fileURLToPath(import.meta.resolve('@clarusjs/editor'))
const SHARED = ['clarusjs/runtime', 'clarusjs/fetch']
const ENTRY = 'repl-editor-entry'

/** The editor modules, as one minified ES module whose default export maps each name to its module. */
export async function bundleReplEditor(): Promise<string> {
  const shims: Record<string, string> = {}
  for (const name of SHARED) {
    const keys = Object.keys(await import(name)).filter((k) => k !== 'default')
    shims['\0shim:' + name] = `const m = globalThis.__cl_repl[${JSON.stringify(name)}]\nexport const { ${keys.join(', ')} } = m\n`
  }
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'repl-editor',
        enforce: 'pre', // before Vite's own resolving, which would bundle a second clarusjs runtime
        async resolveId(id, importer) {
          if (id === ENTRY || id.endsWith('/' + ENTRY)) return '\0' + ENTRY // lib mode makes the entry a path
          if (SHARED.includes(id)) return '\0shim:' + id
          // The entry's imports resolve from the editor package (ProseMirror is its dependency, not the site's).
          if (importer === '\0' + ENTRY) return this.resolve(id, editorEntry, { skipSelf: true })
        },
        load(id) {
          if (id === '\0' + ENTRY)
            return EDITOR_MODULES.map((m, i) => `import * as m${i} from ${JSON.stringify(m)}`).join('\n') +
              `\nexport default { ${EDITOR_MODULES.map((m, i) => `${JSON.stringify(m)}: m${i}`).join(', ')} }\n`
          return shims[id]
        },
      },
    ],
    // ponytail: the emoji list (its own chunk in an app) is inlined; split it if the editor script's size matters
    build: { write: false, minify: true, lib: { entry: ENTRY, formats: ['es'], fileName: 'repl-editor' }, rolldownOptions: { output: { codeSplitting: false } } },
  })
  const outputs = (Array.isArray(result) ? result : [result]) as { output: { type: string; code?: string }[] }[]
  return outputs[0]!.output.filter((o) => o.type === 'chunk').map((o) => o.code).join('\n')
}

// The clarusjs entry points a component imports, typed in the playground (#1769).
const TYPED = ['./runtime', './forms', './fetch', './navigation', './motion', './env']
const clarusjsDir = fileURLToPath(new URL('../../../clarusjs', import.meta.url))

/**
 * clarusjs's declarations for the playground's TypeScript (types.ts): TYPED's, emitted from its source with their
 * docs, by path under /node_modules/clarusjs/, with a package.json whose `exports` name every entry point (the rest
 * have no file there, so an import of one is still `any`; a name that isn't an entry point is an error).
 */
export function clarusjsDeclarations(): Record<string, string> {
  const pkg = JSON.parse(readFileSync(`${clarusjsDir}/package.json`, 'utf8')) as { exports: Record<string, string> }
  const entries = TYPED.map((name) => `${clarusjsDir}/${pkg.exports[name]}`)
  const program = ts.createProgram(entries, {
    target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: [], strict: true, skipLibCheck: true,
    allowImportingTsExtensions: true, rewriteRelativeImportExtensions: true, declaration: true, emitDeclarationOnly: true,
    rootDir: clarusjsDir, outDir: '/out',
  })
  const files: Record<string, string> = {}
  // Forward slashes on Windows too: types.ts looks the files up by URL-like path (#1774 review)
  program.emit(undefined, (file, text) => { files['/node_modules/clarusjs/' + relative('/out', file).replaceAll('\\', '/')] = text })
  const exports = Object.fromEntries(Object.entries(pkg.exports).map(([name, path]) => [name, { types: path.replace(/\.ts$/, '.d.ts') }]))
  files['/node_modules/clarusjs/package.json'] = JSON.stringify({ name: 'clarusjs', type: 'module', exports })
  return files
}

const ID = 'virtual:repl-runtime'
const EDITOR_ID = 'virtual:repl-editor'
const TYPES_ID = 'virtual:repl-types'

/**
 * `import runtime from 'virtual:repl-runtime'`: the bundle above, as a string; `virtual:repl-editor`, the editor's;
 * `virtual:repl-types`, clarusjs's declarations by path (only the types worker imports it).
 */
export function replRuntime(): Plugin {
  return {
    name: 'docs:repl-runtime',
    resolveId: (id) => (id === ID || id === EDITOR_ID || id === TYPES_ID ? '\0' + id : undefined),
    async load(id) {
      // ponytail: read once per dev server; edits to clarusjs's types reach the playground after a restart
      if (id === '\0' + TYPES_ID) return `export default ${JSON.stringify(clarusjsDeclarations())}`
      if (id === '\0' + EDITOR_ID) return `export default ${JSON.stringify(await bundleReplEditor())}`
      if (id !== '\0' + ID) return
      this.addWatchFile(entry) // ponytail: edits to clarusjs's runtime itself need a dev-server restart to reach the frame
      return `export default ${JSON.stringify(await bundleReplRuntime())}`
    },
  }
}

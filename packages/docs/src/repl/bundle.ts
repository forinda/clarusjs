// The preview frame's runtime as one script: runtime-entry.ts bundled with clarusjs/runtime. Used by the Vite plugin
// below (virtual:repl-runtime) and by the e2e tests, which build it the same way.
import { fileURLToPath } from 'node:url'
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

const ID = 'virtual:repl-runtime'
const EDITOR_ID = 'virtual:repl-editor'

/** `import runtime from 'virtual:repl-runtime'`: the bundle above, as a string; `virtual:repl-editor`, the editor's. */
export function replRuntime(): Plugin {
  return {
    name: 'docs:repl-runtime',
    resolveId: (id) => (id === ID || id === EDITOR_ID ? '\0' + id : undefined),
    async load(id) {
      if (id === '\0' + EDITOR_ID) return `export default ${JSON.stringify(await bundleReplEditor())}`
      if (id !== '\0' + ID) return
      this.addWatchFile(entry) // ponytail: edits to clarusjs's runtime itself need a dev-server restart to reach the frame
      return `export default ${JSON.stringify(await bundleReplRuntime())}`
    },
  }
}

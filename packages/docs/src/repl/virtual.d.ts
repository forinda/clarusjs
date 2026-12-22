/** The preview frame's runtime, bundled into one script (src/repl/bundle.ts). */
declare module 'virtual:repl-runtime' {
  const runtime: string
  export default runtime
}

/** The editor modules for the preview frame, bundled into one script (src/repl/bundle.ts). */
declare module 'virtual:repl-editor' {
  const editor: string
  export default editor
}

/** clarusjs's declarations by path under /node_modules/clarusjs/, for the playground's TypeScript (src/repl/bundle.ts). */
declare module 'virtual:repl-types' {
  const files: Record<string, string>
  export default files
}

/** Vite's worker import: `new CompileWorker()` starts src/repl/compile.worker.ts as a module worker. */
declare module '*?worker' {
  const WorkerConstructor: new () => Worker
  export default WorkerConstructor
}

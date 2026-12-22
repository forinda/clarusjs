/// <reference types="vite/client" />
// The playground's types (#1387), in a worker of its own: TypeScript and its lib files are loaded only once someone
// edits (see repl.tscl), never on the main thread. Answers errors, hover and completions for a source.
import ts from 'typescript6'
import clarusjs from 'virtual:repl-types'
import { createTypes } from './types.ts'

// The libs `lib: ES2023, DOM, DOM.Iterable` reach, by file name.
const files = import.meta.glob('../../node_modules/typescript6/lib/lib.{es5,es20*,decorators*,dom,dom.iterable,dom.asynciterable}.d.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
// clarusjs's own declarations (#1769), so its imports are typed: emitted at build (bundle.ts), only in this worker.
const types = createTypes(ts, Object.fromEntries(Object.entries(files).map(([path, text]) => [path.slice(path.lastIndexOf('/') + 1), text])), clarusjs)

/** A question: errors in `source`, or hover / completions at `offset`. */
export type TypesRequest = { id: number; kind: 'diagnostics' | 'hover' | 'completions'; source: string; offset?: number }

addEventListener('message', (event: MessageEvent<TypesRequest>) => {
  const { id, kind, source, offset = 0 } = event.data
  let result: unknown = null
  try {
    result = kind === 'diagnostics' ? types.diagnostics(source) : kind === 'hover' ? types.hover(source, offset) : types.completions(source, offset)
  } catch {} // a question TypeScript can't answer gets no answer, never a broken editor
  postMessage({ id, result })
})

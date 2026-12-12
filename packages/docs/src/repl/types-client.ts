// The page's side of the types worker (#1387): started on the first question (TypeScript is large), each answer
// matched to its question.
import type { Types } from './editor.ts'
import type { TypeCompletion, TypeDiagnostic, TypeHover } from './types.ts'
import TypesWorker from './types.worker.ts?worker'
import type { TypesRequest } from './types.worker.ts'

export function typesClient(onStart: () => void) {
  let worker: Worker | null = null
  let id = 0
  const asked = new Map<number, (result: unknown) => void>()
  function ask<T>(kind: TypesRequest['kind'], source: string, offset?: number): Promise<T | null> {
    if (!worker) {
      worker = new TypesWorker()
      worker.addEventListener('message', (event: MessageEvent<{ id: number; result: unknown }>) => {
        asked.get(event.data.id)?.(event.data.result)
        asked.delete(event.data.id)
      })
      if (kind !== 'diagnostics') queueMicrotask(onStart)
    }
    const request: TypesRequest = { id: ++id, kind, source, offset }
    worker.postMessage(request)
    return new Promise((resolve) => asked.set(request.id, (result) => resolve(result as T | null)))
  }
  const types: Types = {
    hover: (source, offset) => ask<TypeHover>('hover', source, offset),
    completions: (source, offset) => ask<TypeCompletion[]>('completions', source, offset),
  }
  return {
    types,
    diagnostics: (source: string) => ask<TypeDiagnostic[]>('diagnostics', source),
    started: () => worker !== null,
    stop: () => worker?.terminate(),
  }
}

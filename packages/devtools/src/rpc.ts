// Requests to the dev server over Vite's HMR channel (#1650).
type Reply = { id: number; result?: unknown; error?: string }

const pending = new Map<number, [(value: unknown) => void, (error: Error) => void]>()
let last = 0

import.meta.hot?.on('clarusjs:devtools:reply', ({ id, result, error }: Reply) => {
  const waiting = pending.get(id)
  if (!waiting) return
  pending.delete(id)
  if (error) waiting[1](new Error(error))
  else waiting[0](result)
})

/** Asks the dev server for one of api.devtools's answers: 'routes', 'match' or 'components'. */
export function call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
  const hot = import.meta.hot
  if (!hot) return Promise.reject(new Error('clarusjs devtools: needs vite dev'))
  return new Promise<T>((resolve, reject) => {
    const id = ++last
    pending.set(id, [resolve as (value: unknown) => void, reject])
    hot.send('clarusjs:devtools', { id, method, args })
  })
}

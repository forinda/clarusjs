// Requests to the dev server over Vite's HMR channel (#1650).
type Reply = { id: number; result?: unknown; error?: string }

const pending = new Map<number, [(value: unknown) => void, (error: Error) => void]>()
let last = 0

import.meta.hot?.on('clarusjs:devtools:reply', ({ id, result, error }: Reply) => {
  const waiting = pending.get(id)
  if (!waiting) return
  pending.delete(id)
  // An error key at all, even an empty one, is a failure (#2058)
  if (error !== undefined) waiting[1](new Error(error || 'clarusjs devtools: the call failed'))
  else waiting[0](result)
})
// The dev server gone (restarted, the socket dropped): what it would have answered never comes, so each call fails now
import.meta.hot?.on('vite:ws:disconnect', () => {
  for (const [id, [, reject]] of pending) pending.delete(id), reject(new Error('clarusjs devtools: the dev server disconnected'))
})
// ponytail: a fixed wait for a reply; long enough for a cold components walk, a setting if a project needs longer
const WAIT = 60_000

/** Asks the dev server for one of api.devtools's answers: 'routes', 'match' or 'components'. */
export function call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
  const hot = import.meta.hot
  if (!hot) return Promise.reject(new Error('clarusjs devtools: needs vite dev'))
  return new Promise<T>((resolve, reject) => {
    const id = ++last
    // Settled once, whichever comes first: the reply, a disconnect or the wait running out (#2058)
    const timer = setTimeout(() => pending.delete(id) && reject(new Error(`clarusjs devtools: no reply to ${method} in ${WAIT / 1000} s`)), WAIT)
    pending.set(id, [(value) => { clearTimeout(timer); resolve(value as T) }, (error) => { clearTimeout(timer); reject(error) }])
    hot.send('clarusjs:devtools', { id, method, args })
  })
}

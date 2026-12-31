// A +around.ts module that sets a store as it loads (#2127 review): that value is everyone's, as a guard module's is.
import { state } from '../../../src/runtime/signals.ts'
const mode = state('unset')
mode.set('loaded')
export const around = async (_: unknown, next: () => Promise<Response>) => {
  const response = await next()
  response.headers.set('x-mode', mode.get())
  return response
}

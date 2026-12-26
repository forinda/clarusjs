// The Fetching guide's queue demo (#838): one query, defined once. Its fetcher stands in for a request to a server.
import { query } from 'clarusjs/fetch/cache'

export type Draft = { id: number; title: string; saves: number }
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, fail) => {
  const t = setTimeout(done, ms)
  signal.addEventListener('abort', () => { clearTimeout(t); fail(signal.reason) }, { once: true })
})
export const draft = query('demo-draft', async (id: number, { signal }) => {
  await wait(50, signal)
  return { id, title: 'Untitled', saves: 0 } satisfies Draft
})

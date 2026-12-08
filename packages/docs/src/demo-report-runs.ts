// The slow report demo (reference/server, #868): which of a page's steps ran on the server for each ?run= id.
const runs = new Map<string, string[]>()

/** The run's key, as recorded, linked and looked up: ?run=, at most 40 characters. */
export const runKey = (url: URL) => [...(url.searchParams.get('run') ?? '')].slice(0, 40).join('') // by code point: a cut emoji can't be encoded

export function step(url: URL, name: string) {
  const run = runKey(url)
  if (!run) return
  if (runs.size > 1000) runs.clear() // a demo: keep the memory small
  runs.set(run, [...(runs.get(run) ?? []), name].slice(-10)) // the last few steps of a run reused many times
}

export const stepsOf = (run: string) => runs.get(run) ?? []

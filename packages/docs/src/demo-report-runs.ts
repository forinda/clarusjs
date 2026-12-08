// The slow report demo (reference/server, #868): which of a page's steps ran on the server for each ?run= id.
const runs = new Map<string, string[]>()

export function step(url: URL, name: string) {
  const run = url.searchParams.get('run')?.slice(0, 40)
  if (!run) return
  if (runs.size > 1000) runs.clear() // a demo: keep the memory small
  runs.set(run, [...(runs.get(run) ?? []), name])
}

export const stepsOf = (run: string) => runs.get(run) ?? []

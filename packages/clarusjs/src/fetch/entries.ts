// The keyed cache's entries (#287), in a module of their own so clarusjs/testing's cleanup() can empty them (#2198)
// without a function in clarusjs/fetch: bundled, it inlines.
/** @internal */
export type Entry = {
  key: unknown[]; value?: unknown; has: boolean; at: number; invalid: boolean
  seq: number // bumped by each request, invalidate(), setData() and mutate(): only the newest answer is stored
  pending?: Promise<unknown>; users: Set<{ keep: number; push(v: unknown, seq: number): void; rerun(): void }>; keep?: number; drop?: ReturnType<typeof setTimeout>
  ac?: AbortController // a resource's request: aborted when no resource waits for it
  o?: number; b?: [unknown]; k?: boolean // optimistic edits in flight, the value before them, whether one worked (#1106)
}
/** @internal */
export const cache = new Map<string, Entry>()

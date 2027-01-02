// A navigation in progress, as clarusjs/navigation's hooks get it. In a file of its own, with no DOM type, so the
// server entry points that reach clarusjs/navigation's declarations (through Routes) type-check without the DOM lib (#2251).

/**
 * A navigation in progress, as the `navigating` store and the swap hooks see it: where it comes from and goes, its
 * type (push, replace, reload, traverse), its phase, and a signal that aborts when a newer navigation takes over.
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#navigating
 */
export type Transition = { from: URL; to: URL; type: string; phase: 'guarding' | 'loading' | 'swapping'; signal: AbortSignal }

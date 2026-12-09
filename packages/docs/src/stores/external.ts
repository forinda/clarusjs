// The External stores guide's demo: a store with Zustand's vanilla contract (getState, setState, subscribe), written by
// hand so the site needs no dependency. clarusjs/interop's from() turns it into a signal islands share.
type Listener<S> = (state: S, previous: S) => void

function createStore<S extends object>(initial: S) {
  let state = initial
  const listeners = new Set<Listener<S>>()
  return {
    getState: () => state,
    setState(part: Partial<S>) {
      const previous = state
      state = { ...state, ...part }
      listeners.forEach((l) => l(state, previous))
    },
    subscribe(l: Listener<S>) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
  }
}

export const counter = createStore({ n: 0 })

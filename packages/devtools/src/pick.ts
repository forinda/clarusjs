// Pick in the Vite DevTools dock: a toggle action entry whose module the hub loads in the page. The dock's button turns
// the page's element picker (ui.ts) on and off; a pick opens the clarusjs panel on that element's component, and the
// picker turning itself off (Escape, a pick) releases the button.
import { EVENTS, type Bridge } from './bridge.ts'

/** The part of the hub's client script context (`@vitejs/devtools-kit/client`) used here. */
type Context = {
  current: { events: { on(event: 'entry:activated' | 'entry:deactivated', listener: () => void): unknown } }
  docks: { switchEntry(id: string): Promise<boolean>; setActionActive(id: string, active: boolean): Promise<boolean> }
}

export default function pick({ current, docks }: Context): void {
  const page = () => (globalThis as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools
  current.events.on('entry:activated', () => page()?.pick(true))
  current.events.on('entry:deactivated', () => page()?.pick(false))
  addEventListener(EVENTS.pick, (e) => { if (!(e as CustomEvent<{ on: boolean }>).detail.on) void docks.setActionActive('clarusjs:pick', false) })
  addEventListener(EVENTS.picked, () => void docks.switchEntry('clarusjs'))
}

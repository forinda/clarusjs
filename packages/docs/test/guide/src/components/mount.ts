// mount.ts: puts a component's server HTML in the document and attaches its island, as the browser would.
import { parseIslandData, scope } from 'clarusjs/runtime'

// Typed by the component's render (x.tscl?render is), so mount() checks the props it's given
type Server = { render(...args: any[]): string | Promise<string> }
type Client = { attach(root: Element, props: object, state?: object): ((props: object) => void) | void }

export async function mount<S extends Server>(server: S, client: Client, ...args: Parameters<S['render']>) {
  // happy-dom has no getAnimations, which @transition reads: none run there
  ;(document as { getAnimations?: () => Animation[] }).getAnimations ??= () => []
  const host = document.createElement('div')
  host.innerHTML = await server.render(...args)
  document.body.append(host)
  const island = host.querySelector('cl-island')!
  const state = island.getAttribute('s')
  // Assigned in the callback below: declared with `as` so TypeScript doesn't narrow it to its initial undefined.
  let update = undefined as ((props: object) => void) | undefined
  const dispose = scope(() => { update = client.attach(island, parseIslandData(island.getAttribute('p')!) as object, state ? parseIslandData(state) as object : undefined) || undefined })
  return { host, island, update, unmount: () => { dispose(); host.remove() } }
}

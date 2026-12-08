// mount.ts: puts a component's server HTML in the document and attaches its island, as the browser would.
import { parseIslandData, scope } from 'clarusjs/runtime'

type Server = { render(props: object, slots?: object, options?: object): string | Promise<string> }
type Client = { attach(root: Element, props: object, state?: object): ((props: object) => void) | void }

export async function mount(server: Server, client: Client, props: object = {}) {
  const host = document.createElement('div')
  host.innerHTML = await server.render(props)
  document.body.append(host)
  const island = host.querySelector('cl-island')!
  const state = island.getAttribute('s')
  let update: ((props: object) => void) | void = undefined
  const dispose = scope(() => { update = client.attach(island, parseIslandData(island.getAttribute('p')!) as object, state ? parseIslandData(state) as object : undefined) })
  return { host, island, update, unmount: () => { dispose(); host.remove() } }
}

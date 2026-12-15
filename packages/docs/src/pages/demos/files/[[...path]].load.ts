// A folder tree for the client catch-all demo: each folder is a page, /demos/files itself the top one.
const tree: Record<string, string[]> = {
  '': ['guide', 'reference'],
  guide: ['routing', 'client routes'],
  'guide/routing': [],
  'guide/client routes': [],
  reference: ['navigation'],
  'reference/navigation': [],
}

export function entries() {
  return Object.keys(tree).map((path) => ({ path }))
}

/** Runs at build; the router fetches the result as /demos/files/<path>/__data.json. */
export function load({ params }: { params: { path: string } }) {
  return { children: tree[params.path] ?? [] }
}

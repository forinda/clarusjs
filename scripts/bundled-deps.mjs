// A Vite plugin that lists the packages a build bundled (#897·6): a self-contained bundle (the language server, the
// VS Code extension) declares no dependencies, so `npm audit` and a reader can't see what's inside. The list is
// written beside the bundle as JSON, sorted: each package and version once (one can be bundled in two versions), with
// the license from its package.json.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/** @param {{ fileName: string, root?: string }} options */
export function bundledDeps({ fileName, root = process.cwd() }) {
  const self = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).name
  /** @type {Map<string, { name: string, version: string, license: string } | null>} */
  const owners = new Map()
  // The nearest package.json with a name and a version (a folder's `{ "type": "module" }` stub has neither).
  const owner = (dir) => {
    if (owners.has(dir)) return owners.get(dir)
    const file = join(dir, 'package.json')
    let found = null
    const pkg = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined
    if (pkg?.name && pkg.version) found = { name: pkg.name, version: pkg.version, license: typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? 'UNKNOWN' }
    else if (dirname(dir) !== dir) found = owner(dirname(dir))
    owners.set(dir, found)
    return found
  }
  return {
    name: 'bundled-deps',
    apply: 'build',
    generateBundle(_, bundle) {
      const seen = new Map()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const id of Object.keys(chunk.modules)) {
          if (id.startsWith('\0') || !id.startsWith('/') && !/^[A-Za-z]:/.test(id)) continue // virtual modules
          const pkg = owner(dirname(id.split('?')[0]))
          if (pkg && pkg.name !== self) seen.set(`${pkg.name}@${pkg.version}`, pkg)
        }
      }
      const list = [...seen.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1))
      this.emitFile({ type: 'asset', fileName, source: `[\n${list.map((p) => JSON.stringify(p)).join(',\n')}\n]\n` })
    },
  }
}

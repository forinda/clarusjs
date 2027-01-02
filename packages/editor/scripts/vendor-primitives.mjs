// #2248: ui-primitives ships TypeScript source, which Node won't strip under node_modules, so a built behaviour that
// imports it couldn't load in plain Node (a server, Vitest without the clarusjs plugin). The build copies the
// primitives the editor uses, types stripped, into dist/vendor/, and points dist's imports at them. Both are
// self-contained (no imports of their own).
// ponytail: an app with ui-primitives too gets a second copy of these two (about 2 KB gzip); they keep no state
// between copies. Upgrade path: ui-primitives shipping compiled JavaScript, then this step goes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const USED = ['position', 'roving-focus']

/** Writes dist/vendor/<name>.js for each primitive used, and rewrites dist's JavaScript to import them there. */
export function vendorPrimitives(dist, source) {
  mkdirSync(join(dist, 'vendor'), { recursive: true })
  for (const name of USED) {
    const code = readFileSync(join(source, `${name}.ts`), 'utf8')
    if (/^\s*import\s/m.test(code)) throw new Error(`vendor-primitives: ${name}.ts imports something: vendor that too`)
    writeFileSync(join(dist, 'vendor', `${name}.js`), stripTypeScriptTypes(code, { mode: 'strip' }))
  }
  for (const file of readdirSync(dist, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.js') || file.startsWith('vendor')) continue
    const path = join(dist, file)
    const code = readFileSync(path, 'utf8')
    const out = code.replace(/(['"])@clarusjs\/ui-primitives\/([\w-]+)\.js\1/g, (m, q, name) => {
      if (!USED.includes(name)) throw new Error(`vendor-primitives: ${file} imports ui-primitives' ${name}: add it to USED`)
      const to = relative(dirname(path), join(dist, 'vendor', `${name}.js`)).replaceAll('\\', '/')
      return q + (to.startsWith('.') ? to : `./${to}`) + q
    })
    if (out !== code) writeFileSync(path, out)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url))
  vendorPrimitives(resolve(here, '../dist'), dirname(fileURLToPath(import.meta.resolve('@clarusjs/ui-primitives/position.js'))))
}

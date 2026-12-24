// Which clarusjs compiler the server runs. In a trusted workspace, the project's own (so the editor agrees with its
// build) when it exports both compile and parse; otherwise the copy bundled with the server, for both. Never a mix, and
// never the project's code without trust.
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as bundled from 'clarusjs/compiler'

export type Compiler = {
  compile: typeof bundled.compile
  parse: typeof bundled.parse
  ClarusError: typeof bundled.ClarusError
  /** Template lint (#304); a project's older clarusjs has none. */
  lint?: typeof bundled.lint
  /** Built-in icons: a project's clarusjs from before <icon> has none, and the editor then offers no icons. */
  checkIcons?: typeof bundled.checkIcons
  source: 'project' | 'bundled'
}

const BUNDLED: Compiler = { compile: bundled.compile, parse: bundled.parse, ClarusError: bundled.ClarusError, lint: bundled.lint, checkIcons: bundled.checkIcons, source: 'bundled' }

/**
 * Whether `name` is installed for `root`: in its node_modules or one in a folder above it up to `boundary` (the trusted
 * workspace folder: an app in a monorepo, #879·2 review, gets what the monorepo hoisted), never above that.
 */
export function installedWithin(root: string, boundary: string, name: string): boolean {
  const top = resolve(boundary)
  for (let dir = resolve(root); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'node_modules', name, 'package.json'))) return true
    if (dir === top || dirname(dir) === dir || !(dir + sep).startsWith(top + sep)) return false
  }
}

export async function loadCompiler(root: string, trusted: boolean, log: (message: string) => void, boundary = root): Promise<Compiler> {
  if (!trusted) {
    log('clarusjs: using the compiler bundled with the language server (the workspace isn\'t trusted)')
    return BUNDLED
  }
  // The project's own clarusjs: in node_modules inside the trusted folder only (the app's, or one the monorepo it's in
  // hoisted it to). Not a folder's above the trusted one (outside what was trusted), NODE_PATH, or the server's own
  // node_modules. A monorepo opened at a package with clarusjs hoisted above it gets the bundled compiler. Node then
  // resolves from the app, so the nearest one wins, which is inside the folder too.
  let entry: string | undefined
  if (installedWithin(root, boundary, 'clarusjs')) {
    try { entry = createRequire(join(root, 'package.json')).resolve('clarusjs/compiler') } catch {}
  }
  if (!entry) {
    log('clarusjs: using the bundled compiler (the project has no clarusjs)')
    return BUNDLED
  }
  try {
    const own = await import(pathToFileURL(entry).href)
    if (typeof own.compile === 'function' && typeof own.parse === 'function' && typeof own.ClarusError === 'function') {
      log(`clarusjs: using the project's compiler (${entry})`)
      return { compile: own.compile, parse: own.parse, ClarusError: own.ClarusError, lint: typeof own.lint === 'function' ? own.lint : undefined, checkIcons: typeof own.checkIcons === 'function' ? own.checkIcons : undefined, source: 'project' }
    }
    log('clarusjs: using the bundled compiler (the project\'s clarusjs is too old: it has no parse)')
  } catch (err) {
    log(`clarusjs: using the bundled compiler (the project's couldn't be loaded: ${(err as Error).message})`)
  }
  return BUNDLED
}

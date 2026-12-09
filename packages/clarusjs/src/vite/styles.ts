// Component styles: each component's compiled CSS (cached by its source), served on its own in dev (note.tscl.css,
// #728) and gathered into one stylesheet for a build.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { clientCompile, type Files } from './graph.ts'
import { normalizePath } from 'vite'
import { real, scopeFor, STYLES_FILE } from './shared.ts'

/** A component's compiled CSS ('' without a top-level <style>), from the cache while its source is unchanged. */
export function componentCss(root: string, files: Files, file: string, text = files.read(file, root)): string {
  // Only a top-level <style> gives a component CSS: most files (every Markdown page) have none, so skip compiling.
  if (!/<style[\s>]/i.test(text)) return ''
  // The scope comes from the path relative to the app root: one file in two apps (a workspace) has two.
  // Cached by its source (clientCompile): a change recompiles only the file that changed (a site with hundreds of
  // styled components otherwise compiles all of them on every edit).
  return clientCompile(file, text, scopeFor(root, file), files.layouts(file, root), files.names(root)).css
}

/**
 * A component's stylesheet in dev (#728): its own CSS module, served by Vite and linked by the pages that use it, at
 * the component's path plus .css (note.tscl.css). A path, not a query: Vite's client relinks an updated stylesheet as
 * its path plus ?t=…, dropping any other query.
 */
export const STYLE_SUFFIX = '.css'

/**
 * The order components' styles come in, the same in dev (a link each) and in a build (one stylesheet), so rules of equal
 * specificity resolve alike: src/ files in the order src/ lists them, then the rest (packages) by path.
 */
export function styleOrder(root: string, files: Pick<Files, 'find'>): (a: string, b: string) => number {
  const key = (f: string) => normalizePath(real(f))
  const order = new Map(files.find(resolve(root, 'src')).map((f, i) => [key(f), i]))
  return (a, b) => {
    const [x, y] = [order.get(key(a)) ?? Infinity, order.get(key(b)) ?? Infinity]
    if (x !== y) return x < y ? -1 : 1
    return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0
  }
}

/** Write .clarusjs/styles.css (the build's one stylesheet) from every component under src/; false when none has a <style>. */
export function writeStyles(root: string, files: Files): boolean {
  let css = ''
  // @reference and @import statements (the compiler puts them first) gather at the top of the file, once each, with
  // relative paths rewritten from the component's folder to .clarusjs/ ("tailwindcss" and URLs stay as written).
  const head = new Set<string>()
  const outDir = resolve(root, '.clarusjs')
  for (const file of [...files.components(root)].sort(styleOrder(root, files))) {
    try {
      let out = componentCss(root, files, file)
      if (!out) continue
      out = out.replace(/^(?:[ \t]*@(?:reference|import)\b[^;{]*;[ \t]*\n?)+/, (statements) => {
        for (const statement of statements.split(';').map((x) => x.trim()).filter(Boolean)) {
          head.add(statement.replace(/(["'])(\.{1,2}\/[^"']*)\1/, (_, q: string, spec: string) => {
            const target = relative(outDir, resolve(file, '..', spec)).split(sep).join('/')
            return q + (target.startsWith('.') ? target : `./${target}`) + q
          }) + ';')
        }
        return ''
      })
      if (out) css += `/* ${relative(root, file).split(sep).join('/')} */\n${out}`
    } catch {} // compile errors are reported when the component itself is compiled
  }
  css = [...head].map((x) => `${x}\n`).join('') + css
  // Written only when it changed (#1051): the config hook runs per environment, and a rewrite wakes file watchers.
  const out = resolve(root, STYLES_FILE)
  let old: string | undefined
  try { old = readFileSync(out, 'utf8') } catch {}
  if (old !== css) {
    mkdirSync(outDir, { recursive: true })
    writeFileSync(out, css)
  }
  return css !== ''
}

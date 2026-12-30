// #915·6: copy a part of the layout into the site to edit it (clarusjs-docs-eject), and notice when the theme's part
// changed since. Plain JavaScript, Node only: the CLI and themeDocs() run it, no page does.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The layout's replaceable parts (#361) and their files in src/parts/. */
export const PARTS = { header: 'header.tscl', sidebar: 'sidebar.tscl', contents: 'contents.tscl', pageFooter: 'page-footer.tscl', footer: 'footer.tscl', tabBar: 'tab-bar.tscl', localNav: 'local-nav.tscl', megaMenu: 'mega-menu.tscl' }
/**
 * A part's file, by its name: only the parts' own names (#2037), not ones every object has (toString, constructor).
 * @param {string} key
 * @returns {string | undefined}
 */
export const partFile = (key) => Object.hasOwn(PARTS, key) ? /** @type {Record<string, string>} */ (PARTS)[key] : undefined
const PARTS_DIR = fileURLToPath(new URL('./parts/', import.meta.url))
const version = () => JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')).version
const hashOf = (/** @type {string} */ text) => createHash('sha256').update(text).digest('hex').slice(0, 12)
// The stamp, the copy's first line: which part, from which version, and the part's text then (as a hash)
const STAMP = /^\{\{-- ejected from @clarusjs\/theme-docs ([^,]+), parts\/([\w.-]+) \(([0-9a-f]{12})\)/

/**
 * A part's text as the site's own file: its relative imports point at the package (they'd resolve nowhere from the
 * site), and its first line stamps the version and the part's text, so themeDocs() notices when the theme's part changes.
 * @param {string} key the part's name in `components` (header, sidebar, contents, pageFooter, footer, tabBar, localNav, megaMenu)
 * @returns {string}
 */
export function ejected(key) {
  const part = partFile(key)
  if (!part) throw new Error(`clarusjs-docs-eject: ${key} isn't a part of the theme; the parts are ${Object.keys(PARTS).join(', ')}`)
  const text = readFileSync(join(PARTS_DIR, part), 'utf8')
  const body = text.split('\n').map((line) => /\bimport\b/.test(line)
    ? line.replace(/(['"])\.\.\/([^'"]+)\1/g, '$1@clarusjs/theme-docs/$2$1').replace(/(['"])\.\/([^'"]+)\1/g, '$1@clarusjs/theme-docs/parts/$2$1')
    : line).join('\n')
  return `{{-- ejected from @clarusjs/theme-docs ${version()}, parts/${part} (${hashOf(text)}): yours to edit; the build says when the theme's part changes --}}\n${body}`
}

/**
 * Writes a part's copy into the site (`src/theme/<file>` unless `to` says where) and returns its path, relative to
 * the site. An existing file is left as it is.
 * @param {string} key
 * @param {string} root the site's folder
 * @param {string} [to]
 */
export function eject(key, root, to) {
  const text = ejected(key)
  const file = resolve(root, to ?? join('src/theme', /** @type {string} */ (partFile(key))))
  if (existsSync(file)) throw new Error(`clarusjs-docs-eject: ${relative(root, file)} exists already: move it or pass another path`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  return relative(root, file).split('\\').join('/')
}

/**
 * The site's copied parts whose theme part changed since they were copied, as warnings: by the hash of the part's
 * text, so a release that leaves the part alone says nothing.
 * @param {Map<string, string>} overrides the site's file for each part's file (as themeDocs() resolves them)
 * @param {string} root
 * @returns {string[]}
 */
export function staleCopies(overrides, root) {
  /** @type {string[]} */
  const out = []
  for (const file of overrides.values()) {
    const m = STAMP.exec(readFileSync(file, 'utf8'))
    if (!m) continue
    const now = join(PARTS_DIR, m[2])
    const revision = existsSync(now) && hashOf(readFileSync(now, 'utf8'))
    if (revision && revision !== m[3]) {
      // the revision it names is the one to compare with: --stamp takes it, so a theme changed again since isn't marked seen
      out.push(`themeDocs: ${relative(root, file)} was copied from the theme's parts/${m[2]} in ${m[1]}, which has changed since (now ${version()}, revision ${revision}): compare the two (node_modules/@clarusjs/theme-docs/src/parts/${m[2]}), then mark the copy current with clarusjs-docs-eject --stamp ${relative(root, file)} --revision ${revision}`)
    }
  }
  return out
}

/**
 * Marks a copied part as up to date with the installed theme, once you've compared it with the theme's part: its
 * first line gets the current version and the part's current text. Returns the part's file name.
 * `revision` is the one you compared with, as the build's warning names it (#1872 review): if the installed part is
 * another by now, nothing is marked.
 * @param {string} file the copy
 * @param {string} revision
 */
export function restamp(file, revision) {
  const text = readFileSync(file, 'utf8')
  const m = STAMP.exec(text)
  if (!m) throw new Error(`clarusjs-docs-eject: ${file} has no stamp (its first line says which part it was copied from)`)
  const now = readFileSync(join(PARTS_DIR, m[2]), 'utf8')
  if (revision !== hashOf(now)) throw new Error(`clarusjs-docs-eject: the theme's parts/${m[2]} is revision ${hashOf(now)} now, not ${revision}: compare the copy with it again, then --stamp it with that revision`)
  writeFileSync(file, text.replace(/^[^\n]*/, `{{-- ejected from @clarusjs/theme-docs ${version()}, parts/${m[2]} (${hashOf(now)}): yours to edit; the build says when the theme's part changes --}}`))
  return m[2]
}

#!/usr/bin/env node
// clarusjs-docs-eject (#915·6): copy a part of the layout into the site to edit it. Run from the docs site's folder.
//
//   clarusjs-docs-eject <part> [--to <path>]   copy the part (header, sidebar, contents, pageFooter, footer, tabBar, localNav, megaMenu) to
//                                              src/theme/<file>.tscl, its imports pointed at the package
//   clarusjs-docs-eject --stamp <file> --revision <hash>
//                                              after comparing a copy with the theme's changed part (the revision
//                                              the build's warning names): mark it current
// @see https://clarusjs.com/docs-sites/customizing#replacing-a-part
import { eject, PARTS, restamp } from './eject.js'

const args = process.argv.slice(2)
const value = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
try {
  const stamp = value('--stamp')
  if (stamp) {
    const revision = value('--revision')
    if (!revision) throw new Error('clarusjs-docs-eject --stamp: say which revision you compared the copy with, --revision <hash>, as the build\'s warning names it')
    console.log(`${stamp}: marked current with revision ${revision} of the theme's parts/${restamp(stamp, revision)}`)
  } else {
    const key = args.find((a) => !a.startsWith('--') && a !== value('--to'))
    if (!key) throw new Error(`usage: clarusjs-docs-eject <part> [--to <path>] | --stamp <file> --revision <hash>; the parts are ${Object.keys(PARTS).join(', ')}`)
    const file = eject(key, process.cwd(), value('--to'))
    console.log(`Copied the ${key} part to ${file}. Use it in vite.config.ts:\n\n  themeDocs({ components: { ${key}: '/${file}' } })`)
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}

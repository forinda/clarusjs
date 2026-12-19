// The site's pages, read once before any worker starts (#1672): hmr.spec breaks slots.md's front matter on purpose
// while it runs, and a worker reading the pages then would see the broken title. site.spec reads this file instead.
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { readPages } from '@clarusjs/theme-docs/vite.js'

export default function setup() {
  const file = resolve(tmpdir(), `clarusjs-docs-pages-${process.pid}.json`)
  writeFileSync(file, JSON.stringify(readPages(resolve(import.meta.dirname, '../src/pages'))))
  process.env.DOCS_PAGES = file // workers start after this, with it in their environment
}

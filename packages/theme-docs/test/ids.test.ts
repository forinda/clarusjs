// #2029: the layout's fixed ids (sidebar, more, content, search-results…) against a page's heading ids, as
// @clarusjs/content slugs them ("## Sidebar" → id="sidebar": the docs site's /guide/ui-primitives has it today).
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { themeDocs } from '../src/vite.js'

let html = ''
beforeAll(async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'probe-td-ids-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/theme-docs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../node_modules/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  w('src/config.ts', `export const config = { brand: { text: 'acme' }, search: true, social: [{ label: 'GitHub', href: 'https://github.com/x', icon: 'github' }], sections: [{ key: 'guide', title: 'Guide', href: '/guide/layout', groups: [{ title: 'Basics', items: [{ title: 'Layout', href: '/guide/layout' }] }] }] }\n`)
  // #2029 review: and the ids a heading named after the theme's own ids would get (## TD Sidebar → td-sidebar)
  const headings = [['sidebar', 'Sidebar'], ['content', 'Content'], ['more', 'More'], ['search-results', 'Search results'], ['td-sidebar', 'TD Sidebar'], ['td-search-results', 'TD Search results'], ['td-content', 'TD Content'], ['td-toc-title', 'TD toc title']]
  w('src/pages/guide/layout.tscl', `@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../../config.ts'\n<layout [config]="config" [title]="'Layout'" [path]="'/guide/layout'" [headings]="${JSON.stringify(headings.map(([id, text]) => ({ id, text, level: 2 }))).replaceAll('"', "'")}"><h1>Layout</h1>${headings.map(([id, text]) => `<h2 id="${id}">${text}</h2><p>About the ${text}.</p>`).join('')}</layout>\n`)
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [themeDocs(), clarusjs()] })).buildApp()
  html = readFileSync(resolve(root, 'dist/client/guide/layout/index.html'), 'utf8')
}, 120_000)

test('#2029 every id on the page is unique (a heading named Sidebar, Content, More or Search results)', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
  const twice = ids.filter((id, i) => ids.indexOf(id) !== i)
  expect(twice).toEqual([])
})

test("#2029 \"On this page\"'s link to the Sidebar heading reaches the heading, not the theme's sidebar", () => {
  // the first element with the id is what #sidebar scrolls to, and what getElementById returns
  const first = /<[a-z][a-z0-9]*\b[^>]*\sid="sidebar"[^>]*>/.exec(html)?.[0] ?? ''
  expect(first).toMatch(/^<h2\b/)
})

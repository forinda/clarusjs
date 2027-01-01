// A section with `flat: true` (a short list, where group headings leave an awkward, mostly empty box): its sidebar is
// its pages as one list of links, in sidebar order, with no group headings to open or close.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { themeDocs } from '../src/vite.js'
import { flatOf, pagesNav, type Section } from '../src/nav.ts'

const unscoped = (html: string) => html.replace(/ class="cl-c-[\w-]+"/g, '').replace(/ cl-c-[\w-]+(?=[" ])/g, '')
const notes: Section = {
  key: 'notes', title: 'Notes', href: '/notes/a', flat: true,
  groups: [
    { title: 'Notes', items: [{ title: 'A', href: '/notes/a' }, { title: 'Sub', items: [{ title: 'B', href: '/notes/b', badge: 'New' }] }] },
    { title: 'More', collapsed: true, items: [{ title: 'C', href: '/notes/c' }] },
  ],
}
const guide: Section = { key: 'guide', title: 'Guide', href: '/guide/start', groups: [{ title: 'Basics', items: [{ title: 'Start', href: '/guide/start' }] }] }

test('flatOf(): a flat section\'s pages in sidebar order, nested groups too; undefined for a grouped one', () => {
  expect(flatOf([notes, guide], '/notes/b')?.map((i) => i.href)).toEqual(['/notes/a', '/notes/b', '/notes/c'])
  expect(flatOf([notes, guide], '/guide/start')).toBeUndefined()
})

test('pagesNav() keeps flat, and pages found under a flat section are in its list', () => {
  const [filled] = pagesNav([{ ...notes, groups: [] }], [{ href: '/notes/z', title: 'Z', file: 'z.md', order: 2 }, { href: '/notes/y', title: 'Y', file: 'y.md', group: 'Later', order: 1 }])
  expect(filled!.flat).toBe(true)
  expect(flatOf([filled!], '/notes/z')?.map((i) => i.title)).toEqual(['Y', 'Z']) // groups as pagesNav() orders them (by their first page's order), then each group's pages
})

let sidebar = ''
let grouped = ''
beforeAll(async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'theme-docs-flat-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/theme-docs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../node_modules/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  w('src/config.ts', `export const config = { brand: { text: 'acme' }, sections: ${JSON.stringify([notes, guide])} }\n`)
  const part = (path: string) => `@import docsSidebar from '@clarusjs/theme-docs/parts/sidebar.tscl'\n@import { config } from '../../config.ts'\n<html><head><title>x</title></head><body><docsSidebar [config]="config" [path]="'${path}'" /></body></html>\n`
  for (const p of ['/notes/a', '/notes/b', '/notes/c']) w(`src/pages${p}.tscl`, part(p))
  w('src/pages/guide/start.tscl', part('/guide/start'))
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [themeDocs(), clarusjs()] })).buildApp()
  const read = (p: string) => /<div id="td_sidebar"[\s\S]*<\/div>/.exec(unscoped(readFileSync(resolve(root, `dist/client${p}/index.html`), 'utf8')))![0]
  sidebar = read('/notes/b')
  grouped = read('/guide/start')
}, 120_000)

test('a flat section\'s sidebar is one list of its links: no group headings, the current one marked, badges kept', () => {
  expect(sidebar).not.toContain('data-group')
  expect(sidebar).not.toMatch(/<details(?! class="td-sidebar-menu")/) // the drawer's links row keeps its own menus
  expect(sidebar).toMatch(/<ul [^>]*\sdata-flat(?=[\s>=])[^>]*>[\s\S]*?href="\/notes\/a"[\s\S]*?href="\/notes\/b" aria-current="page"[\s\S]*?New[\s\S]*?href="\/notes\/c"/)
})

test('a section without it keeps its groups', () => {
  expect(grouped).toMatch(/<details [^>]*data-group="Basics"/)
  expect(grouped).not.toMatch(/\sdata-flat(?=[\s>=])/) // the attribute, not the class that styles it
})

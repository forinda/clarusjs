// #1985 P3: with mobileNav: 'tabs', a phone tab bar: the header's first two entries, Search and More (the rest).
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { themeDocs } from '../src/vite.js'
import { moreOf, tabsOf } from '../src/nav.ts'

const unscoped = (html: string) => html.replace(/ class="cl-c-[\w-]+"/g, '').replace(/ cl-c-[\w-]+(?=[" ])/g, '')
const sections = [
  { key: 'learn', title: 'Learn clarusjs', tab: 'Learn', href: '/learn', icon: 'rocket', groups: [] },
  { key: 'guide', title: 'Guide', href: '/guide/start', menu: 'Docs', icon: 'book', groups: [{ title: 'Basics', items: [{ title: 'Start', href: '/guide/start' }] }] },
  { key: 'ref', title: 'Reference', href: '/ref/api', menu: 'Docs', groups: [] },
  { key: 'faq', title: 'FAQ', href: '/faq', menu: 'Help', groups: [] },
  { key: 'chat', title: 'Chat', href: '/chat', menu: 'Help', groups: [] },
]
const links = [{ label: 'UI', href: 'https://ui.example' }]
const menuLinks = [{ label: 'Releases', href: '/faq' }, { label: 'Blog', href: '/blog' }]

test('#1985: tabsOf: the first two entries (a menu goes to its section holding the page), the rest in More, each address once', () => {
  expect(tabsOf({ sections: sections as never, links, menuLinks }, '/ref/api')).toEqual({
    tabs: [
      { label: 'Learn', href: '/learn', icon: 'rocket', current: false },
      { label: 'Docs', href: '/ref/api', icon: undefined, current: true },
    ],
    more: [{ label: 'FAQ', href: '/faq' }, { label: 'Chat', href: '/chat' }, { label: 'UI', href: 'https://ui.example' }, { label: 'Blog', href: '/blog' }],
  })
  // Outside the menu's sections: its first
  expect(tabsOf({ sections: sections as never }, '/learn').tabs[1]).toEqual({ label: 'Docs', href: '/guide/start', icon: 'book', current: false })
})

test('#1985 P5: moreOf: tiles for the menu holding the page, a panel per other menu, then links; none of the tabs\'', () => {
  expect(moreOf({ sections: sections as never, links, menuLinks }, '/ref/api')).toEqual({
    tiles: [
      { title: 'Guide', href: '/guide/start', icon: 'book', description: undefined, current: false },
      { title: 'Reference', href: '/ref/api', icon: undefined, description: undefined, current: true },
    ],
    panels: [{ key: 'faq', title: 'Help', links: [{ label: 'FAQ', href: '/faq' }, { label: 'Chat', href: '/chat' }] }],
    links: [{ label: 'UI', href: 'https://ui.example' }, { label: 'Blog', href: '/blog' }],
  })
  // Outside every menu: no tiles; Learn is a tab, so not in More; Docs' other section in its panel (its tab goes to Guide)
  expect(moreOf({ sections: sections as never }, '/learn')).toEqual({
    tiles: [],
    panels: [{ key: 'guide', title: 'Docs', links: [{ label: 'Reference', href: '/ref/api' }] }, { key: 'faq', title: 'Help', links: [{ label: 'FAQ', href: '/faq' }, { label: 'Chat', href: '/chat' }] }],
    links: [],
  })
  // #1987 review: two sections of a menu at one address: listed once
  const twice = [...sections, { key: 'help', title: 'Help', href: '/help', menu: 'Support', groups: [] }, { key: 'help2', title: 'Help desk', href: '/help', menu: 'Support', groups: [] }]
  expect(moreOf({ sections: twice as never }, '/learn').panels.at(-1)).toEqual({ key: 'help', title: 'Support', links: [{ label: 'Help', href: '/help' }] })
})

let tabs = ''
let drawer = ''
let panelOnly = ''
beforeAll(async () => {
  const build = async (mobileNav: string, list = sections) => {
    const root = mkdtempSync(resolve(tmpdir(), 'theme-tabs-'))
    const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
    mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
    symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/theme-docs'), 'junction')
    symlinkSync(resolve(import.meta.dirname, '../node_modules/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
    w('src/config.ts', `export const config = { brand: { text: 'acme' }, search: true, mobileNav: '${mobileNav}', sections: ${JSON.stringify(list)}, menuLinks: ${JSON.stringify(list === sections ? menuLinks : [])}, footer: 'f' }\n`)
    w('src/pages/guide/start.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../../config.ts'\n<layout [config]=\"config\" [title]=\"'Start'\" [path]=\"'/guide/start'\" [headings]=\"[{ id: 'one', text: 'One', level: 2 }]\"><h1>Start</h1><h2 id=\"one\">One</h2></layout>\n")
    for (const p of ['index', 'learn', 'ref/api', 'faq', 'chat', 'blog']) w(`src/pages/${p}.tscl`, '<h1>Page</h1>\n')
    await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [themeDocs(), clarusjs()] })).buildApp()
    return unscoped(readFileSync(resolve(root, 'dist/client/guide/start/index.html'), 'utf8')).replace(/>\s+</g, '><') // tags only: the parts' line breaks
  }
  ;[tabs, drawer, panelOnly] = await Promise.all([build('tabs'), build('drawer'), build('tabs', [{ key: 'guide', title: 'Guide', href: '/guide/start', groups: [{ title: 'Basics', items: [{ title: 'Start', href: '/guide/start' }] }] }, { key: 'learn', title: 'Learn', href: '/learn', menu: 'Docs', groups: [] }, { key: 'ref', title: 'Reference', href: '/ref/api', menu: 'Docs', groups: [] }] as never)])
}, 180_000)

test('#1985: mobileNav: tabs renders the tab bar: tabs, Search (opens the search dialog), More with its sheet', () => {
  const bar = tabs.match(/<nav class="td-tab-bar"[\s\S]*?<\/nav>/)![0]
  expect(bar).toContain('aria-label="Shortcuts"')
  expect(bar).toMatch(/<a href="\/learn"><svg[^>]*data-icon="rocket"[\s\S]*?<span class="td-tab-label">Learn<\/span><\/a>/)
  expect(bar).toMatch(/<a href="\/guide\/start" aria-current="true"><svg[^>]*data-icon="book"[\s\S]*?<span class="td-tab-label">Docs<\/span><\/a>/)
  expect(bar).toMatch(/<button type="button" data-search-open>[\s\S]*?<span class="td-tab-label">Search<\/span><\/button>/)
  expect(bar).toMatch(/<button type="button" popovertarget="td_tab-more">[\s\S]*?More<\/span><\/button>/)
  // P5: the current menu's sections as tiles, the other menu as a row opening its panel, then the other links
  const sheet = bar.match(/<div id="td_tab-more"[\s\S]*<\/div>/)![0]
  expect(sheet).toMatch(/<div class="td-tiles"><a href="\/guide\/start" aria-current="true"><svg[^>]*data-icon="book"[\s\S]*?<span class="td-tile-title">Guide<\/span><\/a><a href="\/ref\/api"><span class="td-tile-title">Reference<\/span><\/a><\/div>/)
  expect(sheet).toMatch(/<button type="button" class="td-sheet-row" popovertarget="td_tab-more-faq">Help<span aria-hidden="true">›<\/span><\/button><div id="td_tab-more-faq" class="td-tab-sheet td-sheet-panel" popover aria-label="Help"><button type="button" class="td-sheet-back" popovertarget="td_tab-more-faq" popovertargetaction="hide">[\s\S]*?Back[\s\S]*?<\/button><p class="td-sheet-title">Help<\/p><a href="\/faq">FAQ<\/a><a href="\/chat">Chat<\/a><\/div>/)
  expect(sheet).toMatch(/<\/div><a href="\/blog">Blog<\/a><\/div>$/)
  // Its tabs need no JavaScript (links, a popover, the search's own listener): the one island is the scroll behaviour (P4)
  expect(bar.match(/<cl-island c="([\w-]+)"/g)).toEqual(['<cl-island c="bar-scroll"'])
  expect(bar).not.toContain('data-cl-e')
})

test("#1985: the default ('drawer') has no tab bar", () => {
  expect(drawer).not.toContain('td-tab-bar')
})

test('#1985 P6: with tabs, the section bar: ☰ with the section and page, "On this page" with its sheet; not with the drawer', () => {
  const bar = tabs.match(/<div class="td-local-nav">[\s\S]*?<\/nav>\s*<\/div>/)![0]
  expect(bar).toMatch(/<button type="button" class="td-local-section" popovertarget="td_sidebar">[\s\S]*?<span class="td-visually-hidden">Open menu: <\/span><span class="td-local-where"><span class="td-local-name">Guide<\/span><span class="td-local-page"> · Start<\/span><\/span><\/button>/)
  expect(bar).toMatch(/<button type="button" class="td-local-toc" popovertarget="td_toc-sheet"><span>On this page<\/span>/)
  expect(bar).toMatch(/<nav id="td_toc-sheet" class="td-tab-sheet td-toc-sheet" popover aria-label="On this page">/)
  expect(drawer).not.toContain('td-local-nav')
})

test('#1987 review: More shows when the only thing left is another menu\'s panel', () => {
  // Guide and Docs (at Learn) are the tabs, the page in neither menu: More holds only Docs' panel, for Reference
  expect(panelOnly).toMatch(/<button type="button" popovertarget="td_tab-more">/)
  expect(panelOnly).toContain('<a href="/ref/api">')
})

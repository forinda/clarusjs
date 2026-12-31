// #1985 P1: a header menu whose sections have descriptions opens as a wide panel (a mega-menu): each section with its
// icon, title and one-line description. A menu without descriptions stays the compact list.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { themeDocs } from '../src/vite.js'
import { isMega, topNav } from '../src/nav.ts'

const unscoped = (html: string) => html.replace(/ class="cl-c-[\w-]+"/g, '').replace(/ cl-c-[\w-]+(?=[" ])/g, '')
const sections = [
  { key: 'guide', title: 'Guide', href: '/guide/start', menu: 'Docs', icon: 'book', description: 'Build a site, step by step', groups: [{ title: 'Basics', items: [{ title: 'Start', href: '/guide/start' }] }] },
  { key: 'ref', title: 'Reference', href: '/ref/api', menu: 'Docs', description: 'Every API, option and attribute', groups: [] },
  { key: 'faq', title: 'FAQ', href: '/faq', menu: 'Help', groups: [] },
  { key: 'chat', title: 'Chat', href: '/chat', menu: 'Help', groups: [] },
]

let html = ''
beforeAll(async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'theme-mega-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/theme-docs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../node_modules/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  w('src/config.ts', `export const config = { brand: { text: 'acme' }, sections: ${JSON.stringify(sections)}, footer: 'f' }\n`)
  w('src/pages/guide/start.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../../config.ts'\n<layout [config]=\"config\" [title]=\"'Start'\" [path]=\"'/guide/start'\"><h1>Start</h1></layout>\n")
  for (const p of ['index', 'ref/api', 'faq', 'chat']) w(`src/pages/${p}.tscl`, '<h1>Page</h1>\n')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [themeDocs(), clarusjs()] })).buildApp()
  html = unscoped(readFileSync(resolve(root, 'dist/client/guide/start/index.html'), 'utf8'))
}, 120_000)

test('#1985: isMega is true for a menu with a described section', () => {
  const [docs, help] = topNav(sections as never)
  expect(isMega(docs!)).toBe(true)
  expect(isMega(help!)).toBe(false)
})

test('#1985: a described menu is a panel of sections with icon, title and description; the current one is marked', () => {
  const panel = html.match(/<span popover id="td_top-menu-guide"[^>]*>([\s\S]*?)<\/span><\/span>/)![0]
  expect(panel).toContain('class="td-mega"')
  expect(panel).toMatch(/<a href="\/guide\/start" aria-current="true"><svg[^>]*data-icon="book"[\s\S]*?<span class="td-mega-title">Guide<\/span><span class="td-mega-text">Build a site, step by step<\/span><\/a>/)
  expect(panel).toMatch(/<a href="\/ref\/api"><span class="td-mega-title">Reference<\/span><span class="td-mega-text">Every API, option and attribute<\/span><\/a>/)
})

test('#1985: a menu without descriptions stays the compact list', () => {
  const list = html.match(/<span popover id="td_top-menu-faq"[^>]*>[\s\S]*?<\/span><\/span>/)![0]
  expect(list).not.toContain('td-mega')
  expect(list).toMatch(/<a href="\/faq">FAQ<\/a><a href="\/chat">Chat<\/a>/)
})

test('#1985 P2: each header entry carries data-fold, and "More" (hidden until the row overflows) holds a hidden copy of each', () => {
  const nav = html.match(/<nav class="td-top-nav"[\s\S]*?<\/nav>/)![0]
  expect(nav).toMatch(/<span class="td-top-menu" data-fold="0">/)
  expect(nav).toMatch(/<span class="td-top-menu" data-fold="1">/)
  const more = nav.match(/<span class="td-top-menu td-top-more" hidden>[\s\S]*$/)![0]
  expect(more).toContain('<button type="button" popovertarget="td_top-more">More</button>')
  expect(more).toMatch(/<span class="td-top-more-group" data-fold-copy="0" hidden><span class="td-top-more-label">Docs<\/span><a href="\/guide\/start">Guide<\/a><a href="\/ref\/api">Reference<\/a><\/span>/)
  expect(more).not.toContain("aria-current") // the current entry never folds: its copy never shows
  expect(more).toMatch(/<span class="td-top-more-group" data-fold-copy="1" hidden><span class="td-top-more-label">Help<\/span>/)
  expect(more).toMatch(/data-cl-u="\d+"/) // its measuring
})

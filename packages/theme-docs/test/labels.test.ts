// #1671 part 2: config.labels translates the theme's own text; what a site leaves out stays English, marked lang="en".
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { themeDocs } from '../src/vite.js'

let html = ''
let first = ''
let lessonPage = ''
// island markers and attribute ids aren't what these tests read
const plain = (h: string) => h.replace(/<!--[^>]*-->/g, '').replace(/ data-cl-[a-z]+="[^"]*"/g, '')

beforeAll(async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'theme-docs-labels-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/theme-docs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../node_modules/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  w('src/config.ts', `export const config = {
  brand: { text: 'acme' },
  lang: 'fr',
  labels: { leaveLesson: 'Quitter la leçon', lessonOf: '{section} · Leçon {n} sur {total}', back: 'Retour', onThisPage: 'Sur cette page', search: 'Rechercher', copy: 'Copier', openMenu: 'Ouvrir le menu', previous: 'Précédent', lastUpdated: 'Mis à jour le', latest: 'actuelle', lightTheme: 'Thème clair' },
  versions: { current: 'v2.0.0', archived: [], links: [] },
  sections: [{ key: 'guide', title: 'Guide', href: '/guide/a', groups: [{ title: 'Base', items: [{ title: 'A', href: '/guide/a' }, { title: 'B', href: '/guide/b' }, { title: 'C', href: '/guide/c' }] }] }],
  pages: [{ href: '/guide/b', title: 'B', file: 'guide/b.tscl', updated: 1700000000 }],
  search: true,
}
`)
  const page = (title: string, path: string, body: string) => `@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import copy from '@clarusjs/theme-docs/copy.tscl'\n@import { config } from '../../config.ts'\n<script lang="ts">\n  import { labelsOf } from '@clarusjs/theme-docs/nav.ts'\n</script>\n<layout [config]="config" [title]="'${title}'" [path]="'${path}'" [headings]="[{ id: 'one', text: 'Un', level: 2 }]">${body}</layout>\n`
  w('src/pages/index.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../config.ts'\n<layout [config]=\"config\" [title]=\"'Accueil'\"><h1>Accueil</h1></layout>\n")
  w('src/pages/guide/a.tscl', page('A', '/guide/a', '<h1>A</h1>'))
  w('src/pages/guide/b.tscl', page('B', '/guide/b', '<h1>B</h1><div class="td-sample"><pre><code>x</code></pre><copy [labels]="labelsOf(config)" /></div>'))
  w('src/pages/guide/c.tscl', "@import lesson from '@clarusjs/theme-docs/lesson.tscl'\n@import { config } from '../../config.ts'\n<lesson [config]=\"config\" [title]=\"'C'\" [path]=\"'/guide/c'\" [headings]=\"[{ id: 'one', text: 'Un', level: 2 }]\"><h1>C</h1><section class=\"step\" aria-labelledby=\"one\"><h2 id=\"one\">Un</h2></section></lesson>\n")
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [themeDocs(), clarusjs()] })).buildApp()
  html = plain(readFileSync(resolve(root, 'dist/client/guide/b/index.html'), 'utf8'))
  first = plain(readFileSync(resolve(root, 'dist/client/guide/a/index.html'), 'utf8'))
  lessonPage = plain(readFileSync(resolve(root, 'dist/client/guide/c/index.html'), 'utf8'))
  if (process.env.DUMP) writeFileSync(process.env.DUMP, html)
}, 120_000)

test('#1671: a label the site gives replaces the English one, with no lang="en"', () => {
  expect(html).toMatch(/<summary[^>]*>Sur cette page<\/summary>/)
  expect(html).toMatch(/aria-labelledby="td-toc-title"[^>]*>\s*<p id="td-toc-title">Sur cette page<\/p>/) // named by its title, which carries its language
  expect(html).toMatch(/<span class="td-search-label[^"]*">Rechercher<\/span>/)
  expect(html).toMatch(/aria-label="Ouvrir le menu"(?![^>]*lang="en")/)
  expect(html).toMatch(/<small[^>]*>Précédent<\/small>/)
  expect(html).toContain('Mis à jour le')
  expect(html).toMatch(/class="td-copy"[^>]*>Copier</)
})

test('#1671: a label the site leaves out stays English, marked lang="en"', () => {
  expect(html).toMatch(/class="td-skip-link[^"]*"[^>]*lang="en"[^>]*>Skip to content</)
  expect(html).toMatch(/aria-label="Close the menu"[^>]*lang="en"/)
  expect(first).toMatch(/<small lang="en">Next<\/small>/) // page A's pager: only Next, which the site didn't translate
})

// #1730 review: the version menus' current row says the site's word for latest
test('#1671: labels.latest names the current version in the version menus', () => {
  expect(html).toMatch(/v2\.0\.0 \(<span>actuelle<\/span>\)/)
  expect(html).not.toMatch(/\(latest\)/)
})

// #1730 review: the theme toggle's title and name are separate labels, each in its own language
test('#1671: the theme toggle\'s title and name each carry their own language', () => {
  const button = /<button[^>]*class="td-theme-toggle[^"]*"[^>]*>[\s\S]*?<\/button>/.exec(html)![0]
  expect(button).toMatch(/title="Thème clair"/)
  expect(button).not.toMatch(/<button[^>]*lang="en"/) // the button (its title) is the site's language
  expect(button).toMatch(/<span class="td-visually-hidden" lang="en">Light theme \(switch to dark\)<\/span>/)
})

test("#1727: a lesson's controls say the site's labels; what it leaves out stays English, marked lang=\"en\"", () => {
  expect(lessonPage).toMatch(/aria-label="Quitter la leçon"(?![^>]*lang="en")/)
  expect(lessonPage).toContain('Guide · Leçon 3 sur 3')
  expect(lessonPage).toMatch(/class="td-back"[^>]*>Retour</)
  expect(lessonPage).toMatch(/aria-label="Steps"[^>]*lang="en"|lang="en"[^>]*aria-label="Steps"/)
  expect(lessonPage).toMatch(/aria-label="Lesson actions"[^>]*lang="en"|lang="en"[^>]*aria-label="Lesson actions"/)
  expect(lessonPage).toMatch(/class="td-primary"[^>]*lang="en"[^>]*>Continue</) // the bar counts the steps when it attaches
})

test('#1777 review: the step links under the English "Steps" list keep the site language: their names are its headings', () => {
  expect(lessonPage).toMatch(/<a href="#one"[^>]*lang="fr"[^>]*>Un</)
})

// @clarusjs/theme-docs: the layout in a real build, used the way a site uses it (config, headings, slots).
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { compile } from 'clarusjs/compiler'
import { themeDocs } from '../src/vite.js'

/** Built HTML without the scope class every component's top-level elements carry (clarusjs#279): not what these tests check. */
const unscoped = (html: string) => html.replace(/ class="cl-c-[\w-]+"/g, '').replace(/ cl-c-[\w-]+(?=[" ])/g, '')

let html = ''
let root = ''

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'theme-docs-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/theme-docs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../node_modules/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  w('src/config.ts', `export const config = {
  brand: { text: 'acme', accent: '.dev' },
  siteUrl: 'https://acme.test',
  image: '/og.png',
  lang: 'en-GB',
  learn: { section: 'learn', progress: '/learn/progress', layout: 'stacked' },
  codeGroups: 'scroll',
  sections: [{ key: 'learn', title: 'Learn', href: '/learn/one', accent: { light: '#8a6100', dark: '#ffd23f' }, groups: [{ title: 'First site', items: [{ title: 'One', href: '/learn/one', xp: 90, minutes: 5 }, { title: 'Two', href: '/learn/two', xp: 60 }] }, { title: 'You', items: [{ title: 'Progress', href: '/learn/progress' }] }] }, { key: 'guide', title: 'Guide', href: '/guide/start', accent: '#5b3fd1', groups: [{ title: 'Basics', icon: 'book', items: [{ title: 'Start', href: '/guide/start', badge: 'New' }, { title: 'Next', href: '/guide/next' }] }, { title: 'Tools', icon: 'wrench', collapsed: true, items: [{ title: 'Extra', href: '/guide/extra' }, { title: 'Deep', collapsed: true, items: [{ title: 'Deeper', collapsed: true, items: [{ title: 'Inner', href: '/guide/inner' }] }] }] }, { title: 'Plain', items: [{ title: 'Plain next', href: '/guide/next#plain' }] }] }, { key: 'api', title: 'API', href: '/guide/next', switch: false, groups: [] }],
  social: [{ label: 'GitHub', href: 'https://github.com/acme/x', icon: 'github' }],
  menuLinks: [{ label: 'Releases', href: '/guide/next' }, { label: 'Guide', href: 'https://example.com/guide' }],
  editLink: 'https://example.com/edit/:file',
  pages: [{ href: '/guide/start', title: 'Start', file: 'guide/start.tscl', updated: 1700000000 }, { href: '/guide/next', title: 'Next', file: 'guide/next.tscl' }],
  footer: 'Acme footer',
  search: true,
}
`)
  const page = (title: string, path: string, body: string) => `@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../../config.ts'\n<layout [config]="config" [title]="'${title}'" [path]="'${path}'" [headings]="[{ id: 'one', text: 'One', level: 2 }, { id: 'two', text: 'Two', level: 3 }]">${body}</layout>\n`
  w('src/pages/guide/start.tscl', page('Start', '/guide/start', "<h1>Start</h1><h2 id=\"one\">One</h2>@slot('sidebar-top') {<p class=\"promo\">Promo</p>}@slot('footer') {<p>Custom footer</p>}@slot('header-end') {<button class=\"tune\">Tune</button>}"))
  w('src/pages/guide/next.tscl', page('Next', '/guide/next', '<h1>Next</h1>'))
  w('src/pages/404.tscl', page('Page not found', '/404', '<h1>Page not found</h1>').replace("'../../config.ts'", "'../config.ts'"))
  w('src/pages/guide/extra.tscl', page('Extra', '/guide/extra', '<h1>Extra</h1>'))
  w('src/pages/guide/inner.tscl', page('Inner', '/guide/inner', '<h1>Inner</h1>'))
  // #915: a page's frontmatter turns parts off (a Markdown page passes its frontmatter; this page writes it out)
  w('src/pages/guide/quiet.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../../config.ts'\n<layout [config]=\"config\" [title]=\"'Quiet'\" [path]=\"'/guide/start'\" [headings]=\"[{ id: 'one', text: 'One', level: 2 }]\" [frontmatter]=\"{ toc: false, prev: false, next: false, editLink: false, lastUpdated: false, wide: true }\"><h1>Quiet</h1><h2 id=\"one\">One</h2></layout>\n")
  w('src/pages/guide/half.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../../config.ts'\n<layout [config]=\"config\" [title]=\"'Half'\" [path]=\"'/guide/next'\" [frontmatter]=\"{ prev: false }\"><h1>Half</h1></layout>\n")
  w('src/pages/guide/other-half.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../../config.ts'\n<layout [config]=\"config\" [title]=\"'Other half'\" [path]=\"'/guide/next'\" [frontmatter]=\"{ next: false }\"><h1>Other half</h1></layout>\n")
  w('src/pages/index.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../config.ts'\n<layout [config]=\"config\" [title]=\"'Home'\"><h1>Home</h1></layout>\n")
  // #915·7: the home page's building blocks
  w('src/pages/welcome.tscl', [
    "@import layout from '@clarusjs/theme-docs/layout.tscl'",
    "@import homeHero from '@clarusjs/theme-docs/hero.tscl'",
    "@import homeFeatures from '@clarusjs/theme-docs/features.tscl'",
    "@import { config } from '../config.ts'",
    "<layout [config]=\"config\" [title]=\"'Welcome'\">",
    "  <home-hero [title]=\"'acme'\" [tagline]=\"'Docs that ship nothing.'\" [text]=\"'Read & build.'\" [image]=\"{ src: '/logo.svg', alt: '' }\" [actions]=\"[{ text: 'Get started', href: '/guide/start' }, { text: 'GitHub', href: 'https://github.com/acme/x', kind: 'ghost' }]\">@slot('aside') {<pre class=\"demo\">demo</pre>}</home-hero>",
    "  <home-features [title]=\"'Why acme'\" [items]=\"[{ title: 'Fast', text: 'No JavaScript.', icon: 'book' }, { title: 'Typed', text: 'Checked.', href: '/guide/next' }]\" />",
    "</layout>",
    '',
  ].join('\n'))
  const lesson = (path: string, body: string) => `@import lesson from '@clarusjs/theme-docs/lesson.tscl'\n@import { config } from '../../config.ts'\n<lesson [config]="config" [title]="'One'" [path]="'${path}'" [headings]="[{ id: 'read', text: 'Read', level: 2 }, { id: 'sub', text: 'Sub', level: 3 }, { id: 'write', text: 'Write', level: 2 }]">${body}</lesson>\n`
  w('src/pages/learn/one.tscl', '@import quiz from \'@clarusjs/theme-docs/quiz.tscl\'\n' + lesson('/learn/one', '<h1>One</h1><p>Intro</p><section class="step" aria-labelledby="read"><h2 id="read">Read</h2></section><section class="step" aria-labelledby="write"><h2 id="write">Write</h2><quiz [name]="\'quiz-0\'" [question]="\'Pick b\'" [options]="[\'a\', \'b\']" [answer]="1"><p>Because.</p></quiz><quiz [name]="\'quiz-1\'" [question]="\'How many times does for (1..4) run?\'" [options]="[\'3\', \'4\']" [answer]="1">@slot(\'question\') {How many times does <code>for (1..4)</code> run?}<p>Four.</p></quiz></section>'))
  w('src/pages/learn/two.tscl', lesson('/learn/two', '<h1>Two</h1>'))
  w('src/pages/learn/progress.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import learnProgress from '@clarusjs/theme-docs/learn-progress.tscl'\n@import { config } from '../../config.ts'\n<layout [config]=\"config\" [title]=\"'Progress'\" [path]=\"'/learn/progress'\"><h1>Progress</h1><learnProgress [config]=\"config\" /></layout>\n")
  w('src/pages/guide/tool.tscl', "@import layout from '@clarusjs/theme-docs/layout.tscl'\n@import { config } from '../../config.ts'\n<layout [config]=\"config\" [title]=\"'Tool'\" [path]=\"'/guide/start'\" [app]=\"true\"><div class=\"tool\">Tool</div></layout>\n")
  // #360: each part on its own, as a site uses one when it composes its own layout.
  w('src/pages/guide/parts.tscl', [
    "@import siteHeader from '@clarusjs/theme-docs/parts/header.tscl'",
    "@import docsSidebar from '@clarusjs/theme-docs/parts/sidebar.tscl'",
    "@import contents from '@clarusjs/theme-docs/parts/contents.tscl'",
    "@import pageFooter from '@clarusjs/theme-docs/parts/page-footer.tscl'",
    "@import siteFooter from '@clarusjs/theme-docs/parts/footer.tscl'",
    "@import { config } from '../../config.ts'",
    "<div class=\"parts\">",
    "  <siteHeader [config]=\"config\" [path]=\"'/guide/start'\" />",
    "  <docsSidebar [config]=\"config\" [path]=\"'/guide/start'\">@slot('top') {<p class=\"top\">Top</p>}</docsSidebar>",
    "  <contents [headings]=\"[{ id: 'a', text: 'A', level: 2 }]\" [inline]=\"true\" />",
    "  <pageFooter [config]=\"config\" [path]=\"'/guide/start'\" />",
    "  <siteFooter [config]=\"config\" />",
    "</div>",
    '',
  ].join('\n'))
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [themeDocs(), clarusjs()] })).buildApp()
  html = unscoped(readFileSync(resolve(root, 'dist/client/guide/start/index.html'), 'utf8'))
}, 120_000)

test('#852: <meta charset> is the first thing in <head>, before the theme\'s inline scripts, on pages and lessons', () => {
  for (const page of ['guide/start', 'learn/one']) {
    const built = readFileSync(resolve(root, `dist/client/${page}/index.html`), 'utf8')
    expect(built, page).toMatch(/<head>\s*<meta charset="utf-8">/)
  }
})

test('#852·3: a page or lesson is an article to social cards (og:type), as its TechArticle says; the home page stays a website', () => {
  for (const page of ['guide/start', 'learn/one']) {
    const built = readFileSync(resolve(root, `dist/client/${page}/index.html`), 'utf8')
    expect(built.match(/<meta property="og:type" content="[^"]*">/g), page).toEqual(['<meta property="og:type" content="article">'])
  }
  // #1844 review: the home page, an app page and the error pages say website themselves, so a client swap from an article puts it back
  for (const page of ['index.html', 'guide/tool/index.html', '404.html']) {
    const built = readFileSync(resolve(root, `dist/client/${page}`), 'utf8')
    expect(built.match(/<meta property="og:type" content="[^"]*">/g), page).toEqual(['<meta property="og:type" content="website">'])
  }
})

// #852·12: the TechArticle says when the page last changed (its last commit, as "Last updated" shows) and who wrote it
// (the site, as an Organization: the brand's name at the site's address).
test('#852·12: the TechArticle has dateModified from the page\'s last commit, and the site as its author', () => {
  const ld = (page: string) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(readFileSync(resolve(root, `dist/client/${page}/index.html`), 'utf8'))![1]!)
  expect(ld('guide/start')).toMatchObject({ '@type': 'TechArticle', headline: 'Start', url: 'https://acme.test/guide/start', dateModified: '2023-11-14T22:13:20.000Z', author: { '@type': 'Organization', name: 'acme', url: 'https://acme.test' } })
  // no commit known (outside git): no date rather than a wrong one
  expect(ld('guide/next')).not.toHaveProperty('dateModified')
  expect(ld('learn/one')).toMatchObject({ author: { '@type': 'Organization', name: 'acme' } })
})

// The crumb as structured data: a BreadcrumbList beside the TechArticle, with absolute addresses
test('a page in a section has a BreadcrumbList: section, page, at the site\'s address; the section\'s own page has none', () => {
  const lds = (page: string) => [...readFileSync(resolve(root, `dist/client/${page}/index.html`), 'utf8').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!))
  expect(lds('guide/next').find((l) => l['@type'] === 'BreadcrumbList')).toEqual({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Guide', item: 'https://acme.test/guide/start' },
      { '@type': 'ListItem', position: 2, name: 'Next', item: 'https://acme.test/guide/next' },
    ],
  })
  expect(lds('guide/start').some((l) => l['@type'] === 'BreadcrumbList')).toBe(false)
})

// #852·4: config.image, the site's card picture, is the TechArticle's image too (absolute, as JSON-LD wants it)
test('#1959: no TechArticle on the home page, an app page or an error page; none with an empty description', () => {
  const lds = (page: string) => [...readFileSync(resolve(root, `dist/client/${page}`), 'utf8').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!))
  for (const page of ['index.html', 'guide/tool/index.html', '404.html']) expect(lds(page).some((l) => l['@type'] === 'TechArticle'), page).toBe(false)
  for (const l of lds('guide/start/index.html')) expect(l.description, 'no empty description').not.toBe('')
})

test('#852·4: the TechArticle\'s image is config.image, made absolute', () => {
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(readFileSync(resolve(root, 'dist/client/guide/start/index.html'), 'utf8'))![1]!)
  expect(ld.image).toBe('https://acme.test/og.png')
})

test('header: brand, section links with the current one marked, social icon links, ⋯ menu, ☰ for the drawer', () => {
  expect(html).toMatch(/<a class="td-brand" href="\/"><span>acme<span class="td-js">\.dev<\/span><\/span><\/a>/)
  expect(html).toContain('<a data-fold="1" href="/guide/start" aria-current="true">Guide</a>') // data-fold: #1985's More
  expect(html).toMatch(/<a href="https:\/\/github\.com\/acme\/x" aria-label="GitHub" title="GitHub">\s*<svg/)
  expect(html).toContain('popovertarget="td_more"')
  expect(html).toContain('<button type="button" class="td-menu-button" popovertarget="td_sidebar" aria-label="Open menu">')
})

test('#1168: a page without a sidebar (the home page) gets ☰ for phones, opening the section links as a drawer', () => {
  const home = unscoped(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8'))
  expect(home).toContain('<button type="button" class="td-menu-button td-site-menu-button" popovertarget="td_site-menu" aria-label="Open menu">')
  expect(home).toMatch(/<nav id="td_site-menu" class="td-site-menu" aria-label="Sections" data-wide="\(width >= 1024px\)" popover>.*<a href="\/guide\/start">Guide<\/a>.*<\/nav>/s)
  expect(home).not.toContain('popovertarget="td_sidebar"')
  // #1331 review: a link named like a section but going elsewhere stays; one going where a section goes doesn't
  const menu = home.match(/<nav id="td_site-menu".*?<\/nav>/s)![0]
  expect(menu).toContain('<a href="https://example.com/guide">Guide</a>')
  expect(menu.match(/href="\/guide\/next"/g)).toHaveLength(1)
  // A page with a sidebar has its drawer for that, with the section links in it
  expect(html).not.toContain('id="td_site-menu"')
})

test('header-end slot: what a site adds to the header, before the theme toggle, kept across navigations', () => {
  expect(html).toMatch(/<span class="td-persist" data-cl-persist="header-end"><button class="tune">Tune<\/button><\/span>\s*<span class="td-persist" data-cl-persist="theme">/)
})

test('sidebar: a popover nav with the current page, slots, and the header links for phones', () => {
  expect(html).toMatch(/<div id="td_sidebar" class="td-sidebar" role="navigation" aria-label="Pages" popover>/)
  expect(html).toMatch(/<a [^>]*href="\/guide\/start" aria-current="page"[^>]*>\s*(?:<span[^>]*>)?Start/)
  expect(html).toContain('<p class="promo">Promo</p>')
  expect(html).toMatch(/<div class="td-sidebar-links[^"]*">.*GitHub/s)
})

test('content and "On this page": crumb, both forms of the table of contents, edit link, last updated, pager, footer slot', () => {
  expect(html).toContain('<p class="td-crumb">Guide › Basics</p>')
  expect(html).toMatch(/<aside class="td-toc" aria-labelledby="td_toc-title">\s*<p id="td_toc-title">On this page<\/p>.*<a href="#one">One<\/a>.*<li class="sub">\s*<a href="#two">Two<\/a>/s)
  expect(html).toMatch(/<details class="td-toc-inline">\s*<summary>On this page<\/summary>/)
  expect(html).toContain('<a class="td-edit" href="https://example.com/edit/guide/start.tscl">')
  expect(html).toMatch(/<p class="td-updated">\s*<span>Last updated<\/span>\s+<time datetime="2023-11-14T22:13:20\.000Z">14 Nov 2023<\/time>\s*<\/p>/) // in the site's en-GB (#2035)
  expect(html).toMatch(/<a class="td-next" href="\/guide\/next"><small>Next<\/small>Next<\/a>/)
  expect(html).toMatch(/<footer class="td-site-footer">\s*<p>Custom footer<\/p>\s*<\/footer>/)
})

test('a page without a date shows none', async () => {
  const next = unscoped(readFileSync(resolve(root, 'dist/client/guide/next/index.html'), 'utf8'))
  expect(next).not.toContain('class="td-updated"')
  expect(next).toContain('<a class="td-edit" href="https://example.com/edit/guide/next.tscl">')
})

test('search: a header button for the island, and the index written next to the pages, in small files', () => {
  expect(html).toMatch(/<span class="td-persist" data-cl-persist="search"><cl-island c="[^"]*search/)
  expect(html).toContain('<dialog class="td-search-dialog" aria-label="Search the docs"')
  const files = readdirSync(resolve(root, 'dist/client/search')).sort()
  expect(files).toContain('s-0.json')
  expect(files).toContain('t-st.json')
  const sections = JSON.parse(readFileSync(resolve(root, 'dist/client/search/s-0.json'), 'utf8'))
  expect(sections).toContainEqual({ u: '/guide/start#one', p: 'Start', h: 'One', t: '' })
  expect(JSON.stringify(sections)).not.toContain('Custom footer')
})

test('lesson layout: a focused header (leave, lesson n of N, one segment per step), the page, a fixed action bar', () => {
  const one = unscoped(readFileSync(resolve(root, 'dist/client/learn/one/index.html'), 'utf8'))
  expect(one).toContain('<title>One</title>')
  expect(one).toMatch(/<header class="td-lesson-header">\s*<a class="td-leave" href="\/learn\/progress" aria-label="Leave the lesson">/)
  expect(one).toContain('<p class="td-eyebrow">Learn · Lesson 1 of 2</p>') // the progress page isn't a lesson
  expect(one).toMatch(/<ol class="td-segments" aria-label="Steps">\s*<li>\s*<a href="#read">Read<\/a>\s*<\/li>\s*<li>\s*<a href="#write">Write<\/a>\s*<\/li>\s*<\/ol>/)
  expect(one).toContain('<main class="td-lesson" id="td_content" tabindex="-1"><h1>One</h1><p>Intro</p><section class="step" aria-labelledby="read">')
  // Hidden until its island attaches: without JavaScript the lesson is a plain page.
  expect(one).toMatch(/<div class="td-lesson-bar" role="region" aria-label="Lesson actions" hidden>\s*<cl-island c="[^"]*lesson-bar" [^>]*p="[^"]*next[^"]*\/learn\/two/)
  expect(one).not.toContain('class="td-sidebar"')
})

test('quiz: an island whose server HTML works without JavaScript (radio options, the answer in a <details>)', () => {
  const one = unscoped(readFileSync(resolve(root, 'dist/client/learn/one/index.html'), 'utf8'))
  expect(one).toContain('<div class="quiz" data-quiz="quiz-0">')
  expect(one).toContain('<p class="quiz-question" id="quiz-0-q">Pick b</p>')
  // #1190: a question slot (content's inline Markdown) in place of the plain text
  expect(one).toMatch(/<p class="quiz-question" id="quiz-1-q">(<!--\[s-->)?How many times does <code>for \(1\.\.4\)<\/code> run\?(<!--\]s-->)?<\/p>/)
  expect(one).toMatch(/<cl-island c="[^"]*quiz-choices"[^>]*><div class="quiz-choices">/)
  // Markers where the island's inputs are read (inputs are reactive since clarusjs #217).
  expect(one).toMatch(/<div class="quiz-options" role="radiogroup" aria-labelledby="quiz-0-q"( data-cl-a="\d+")?>.*<input type="radio" name="quiz-0" value="1"[^>]*>\s+(<!--\[\d+-->)?b(<!--\]-->)?(<!--\[b\d+:-1--><!--\]-->)?<\/label>/s)
  expect(one).toMatch(/<details class="quiz-answer"[^>]*>\s*<summary>Show the answer<\/summary>\s*<p class="quiz-correct">Answer: b<\/p>\s*<p>Because\.<\/p>\s*<\/details>/)
})

test('progress: an XP chip (hidden until it knows the XP) in the lesson header and on Learn pages, and the progress page', () => {
  const one = unscoped(readFileSync(resolve(root, 'dist/client/learn/one/index.html'), 'utf8'))
  const progress = unscoped(readFileSync(resolve(root, 'dist/client/learn/progress/index.html'), 'utf8'))
  expect(one).toMatch(/<header class="td-lesson-header">.*<cl-island c="[^"]*learn-status"[^>]*><a class="td-xp-chip" href="\/learn\/progress" hidden/s)
  expect(progress).toMatch(/<header class="td-site-header">.*<cl-island c="[^"]*learn-status"/s)
  expect(html).not.toContain('learn-status') // a Guide page
  // The page lists the lessons (not itself); its numbers fill in in the browser.
  expect(progress).toMatch(/<cl-island c="[^"]*progress-board"[^>]*>.*<ol class="td-progress-lessons">.*href="\/learn\/one".*href="\/learn\/two".*<\/ol>/s)
  expect(progress).not.toMatch(/progress-lessons.*href="\/learn\/progress"/s)
})

test('app: the header and a full-height main for a tool (a playground), without sidebar, crumb, pager or footer', () => {
  const tool = unscoped(readFileSync(resolve(root, 'dist/client/guide/tool/index.html'), 'utf8'))
  expect(tool).toContain('<a data-fold="1" href="/guide/start" aria-current="true">Guide</a>') // its section is still current
  expect(tool).toMatch(/<main class="td-content td-app" id="td_content" tabindex="-1">\s*<div class="tool">Tool<\/div>\s*<\/main>/)
  expect(tool).not.toContain('id="td_sidebar"')
  expect(tool).not.toContain('class="td-crumb"')
  expect(tool).not.toContain('class="td-page-footer"')
  expect(tool).not.toContain('class="td-site-footer"')
  expect(tool).not.toContain('popovertarget="td_sidebar"') // no drawer to open
  expect(tool).toContain('popovertarget="td_site-menu"') // #1168: the section links, on phones
})

test('#360: the layout is made of public parts, each usable on its own', () => {
  const parts = unscoped(readFileSync(resolve(root, 'dist/client/guide/parts/index.html'), 'utf8'))
  expect(parts).toMatch(/<header class="td-site-header">[\s\S]*<a data-fold="1" href="\/guide\/start" aria-current="true">Guide<\/a>/)
  expect(parts).toMatch(/<div id="td_sidebar" class="td-sidebar" role="navigation" aria-label="Pages" popover>[\s\S]*<p class="top">Top<\/p>[\s\S]*<a [^>]*href="\/guide\/start" aria-current="page"[^>]*>\s*(?:<span[^>]*>)?Start/)
  expect(parts).toMatch(/<details class="td-toc-inline">\s*<summary>On this page<\/summary>[\s\S]*<a href="#a">A<\/a>/)
  expect(parts).toMatch(/<footer class="td-page-footer">[\s\S]*<a class="td-next" href="\/guide\/next">/)
  expect(parts).toMatch(/<footer class="td-site-footer">\s*<p>Acme footer<\/p>\s*<\/footer>/)
  const layout = readFileSync(resolve(import.meta.dirname, '../src/layout.tscl'), 'utf8')
  for (const part of ['header', 'sidebar', 'contents', 'page-footer', 'footer']) expect(layout).toContain(`from './parts/${part}.tscl'`)
})

test('#369: the docs sidebar as designed: groups with an icon and a chevron that collapse, a guide line, the current page marked, badges', () => {
  const sidebar = /<div id="td_sidebar"[\s\S]*?(?=<main)/.exec(html)![0]
  // No search box: search is the header's, on every page and at every width.
  expect(sidebar).not.toContain('data-search-open')
  // Groups are <details>: the current page's group open, a collapsed one closed, each with its icon.
  expect(sidebar).toMatch(/<details [^>]*data-group="Basics"[^>]*open[^>]*>\s*<summary[^>]*>[\s\S]*?<svg[^>]*data-icon="book"[\s\S]*?Basics[\s\S]*?<\/summary>/)
  expect(sidebar).toMatch(/<details [^>]*data-group="Tools"(?![^>]*open)[^>]*>/)
  // The current page: aria-current, and a badge beside its title.
  expect(sidebar).toMatch(/<a [^>]*href="\/guide\/start" aria-current="page"[^>]*>\s*<span[^>]*>Start<\/span>\s*<span [^>]*class="[^"]*badge[^"]*"[^>]*>New<\/span>/)
})

test('#369: a collapsed group holding the current page is open', () => {
  const extra = unscoped(readFileSync(resolve(root, 'dist/client/guide/extra/index.html'), 'utf8'))
  expect(extra).toMatch(/<details [^>]*data-group="Tools"[^>]*open/)
})

test('#1498: a group inside a group is a nested list item with its own <details>; the current page\'s chain is open', () => {
  const page = (path: string) => /<div id="td_sidebar"[\s\S]*?(?=<main)/.exec(unscoped(readFileSync(resolve(root, `dist/client${path}/index.html`), 'utf8')))![0]
  const inner = page('/guide/inner')
  // Tools > Deep > Deeper > Inner: each a <details> in an <li> of its parent's list, all open, the page marked.
  expect(inner).toMatch(/<details [^>]*data-group="Tools"[^>]*open[\s\S]*?<li[^>]*>\s*<details [^>]*data-group="Deep"[^>]*open[^>]*>\s*<summary[^>]*>[\s\S]*?Deep[\s\S]*?<\/summary>\s*<ul[^>]*>\s*<li[^>]*>\s*<details [^>]*data-group="Deeper"[^>]*open[\s\S]*?<a [^>]*href="\/guide\/inner" aria-current="page"/)
  // Elsewhere the collapsed nested groups stay closed.
  expect(page('/guide/extra')).toMatch(/<details [^>]*data-group="Deep"(?![^>]*open)[^>]*>/)
  // prev/next walk into the nested group: the pager's Next link, not the sidebar's.
  const pager = /<footer class="td-page-footer">[\s\S]*?<\/footer>/.exec(unscoped(readFileSync(resolve(root, 'dist/client/guide/extra/index.html'), 'utf8')))![0]
  expect(pager).toMatch(/<a class="td-next" href="\/guide\/inner"[^>]*>[\s\S]{0,200}Inner/)
})

test('#370: the phone drawer as designed: "Menu", a switch between sections, and a links row (menuLinks, then social)', () => {
  const sidebar = /<div id="td_sidebar"[\s\S]*?(?=<main)/.exec(html)![0]
  expect(sidebar).toMatch(/<div class="td-sidebar-head[^"]*">\s*<span[^>]*>Menu<\/span>/)
  const sw = /<div class="td-sidebar-switch[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(sidebar)![1]!
  expect(sw).toMatch(/<a [^>]*href="\/learn\/one"(?![^>]*aria-current)[^>]*>Learn<\/a>/)
  expect(sw).toMatch(/<a [^>]*href="\/guide\/start"[^>]*aria-current="true"[^>]*>Guide<\/a>/)
  expect(sw).not.toContain('API') // switch: false
  // #1983: the header entries the switch lacks first (API), then the links; Releases goes where API goes, so it's listed once
  expect(sidebar).toMatch(/<div class="td-sidebar-links[^"]*">[\s\S]*>API<[\s\S]*GitHub/)
  expect(sidebar).not.toContain('>Releases<')
})

test('#371: a lesson page has the path: course, progress, each lesson with its XP, the steps of this one, an XP footer', () => {
  const one = unscoped(readFileSync(resolve(root, 'dist/client/learn/one/index.html'), 'utf8'))
  const path = /<nav class="td-learn-path[^"]*" aria-label="Lessons"[\s\S]*?<\/nav>/.exec(one)![0].replace(/<!--[\s\S]*?-->/g, '') // without the island's markers
  expect(path).toMatch(/Learn[\s\S]*First site/) // the section, then the course (the lessons' group)
  expect(path).toMatch(/<progress [^>]*max="2"/)
  expect(path).toMatch(/<a [^>]*href="\/learn\/one"[^>]*aria-current="page"[\s\S]*?One[\s\S]*?\+90/)
  expect(path).toMatch(/href="\/learn\/two"[\s\S]*?Two[\s\S]*?\+60/)
  expect(path).toMatch(/5 min/)
  // This lesson's steps (its h2s), as links to them.
  expect(path).toMatch(/<ol [^>]*class="[^"]*path-steps[\s\S]*href="#read"[^>]*>[\s\S]*Read[\s\S]*href="#write"[\s\S]*Write/)
  expect(path).not.toContain('Sub')
  expect(path).toMatch(/<a [^>]*href="\/learn\/progress"[^>]*>[\s\S]*XP/)
  // It's an island: done / current / locked come from the progress in the browser.
  expect(one).toMatch(/<cl-island c="learn-path"/)
})

test('learn.layout: \'stacked\' reaches the lesson bar, which then leaves each step\'s code inline (no side column)', () => {
  const one = readFileSync(resolve(root, 'dist/client/learn/one/index.html'), 'utf8')
  expect(one).toMatch(/<cl-island c="[^"]*lesson-bar" [^>]*p="[^"]*layout[^"]*stacked/)
})

test('codeGroups: \'scroll\' marks the body of pages and lessons, for the one-row code tabs', () => {
  expect(html).toMatch(/<body[^>]* data-code-groups="scroll"/)
  expect(unscoped(readFileSync(resolve(root, 'dist/client/learn/one/index.html'), 'utf8'))).toMatch(/<body[^>]* data-code-groups="scroll"/)
})

test('#915: config.lang is the page\'s <html lang> (default en)', () => {
  expect(html).toMatch(/<html lang="en-GB"/)
  expect(html).not.toMatch(/<(?!html)[^>]* lang="en"/) // an English site's labels need no lang of their own (#1671)
})

// #1707: a section's accent, on <body> (a swap or client navigation brings the new page's body, so it follows)
test('#1707: a page in a section with an accent carries data-section and that accent on <body>; light and dark through light-dark()', () => {
  expect(html).toMatch(/<body[^>]*data-section="guide"/)
  // its tint from it too, on the same element (the :root one is the site accent's)
  expect(html).toMatch(/<body[^>]*style="--td-accent: #5b3fd1; --td-accent-soft: color-mix\(in oklab, var\(--td-accent\) 12%, var\(--td-bg\)\)"/)
  const lesson = unscoped(readFileSync(resolve(root, 'dist/client/learn/one/index.html'), 'utf8'))
  expect(lesson).toMatch(/<body[^>]*data-section="learn"/)
  expect(lesson).toMatch(/<body[^>]*style="--td-accent: light-dark\(#8a6100, #ffd23f\);/)
  const home = unscoped(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8'))
  expect(home).not.toMatch(/<body[^>]*(data-section|style=)/) // no section, nothing set
})

test('#915: frontmatter turns off "On this page", the pager (each side), the edit link and Last updated, and widens the page', () => {
  const quiet = unscoped(readFileSync(resolve(root, 'dist/client/guide/quiet/index.html'), 'utf8'))
  for (const part of ['td-toc', 'td-toc-inline', 'td-edit', 'td-updated', 'td-pager']) expect(quiet, part).not.toMatch(new RegExp(`class="${part}"`))
  expect(quiet).toContain('class="td-content td-wide"')
  // /guide/next has both neighbours (#1804 review: the first entry has no previous one to hide); the plain page shows both
  const both = unscoped(readFileSync(resolve(root, 'dist/client/guide/next/index.html'), 'utf8'))
  expect(both).toContain('class="td-prev"')
  expect(both).toContain('class="td-next"')
  const half = unscoped(readFileSync(resolve(root, 'dist/client/guide/half/index.html'), 'utf8'))
  expect(half).not.toContain('class="td-prev"')
  expect(half).toContain('class="td-next"')
  expect(half).toContain('class="td-edit"')
  const other = unscoped(readFileSync(resolve(root, 'dist/client/guide/other-half/index.html'), 'utf8'))
  expect(other).toContain('class="td-prev"')
  expect(other).not.toContain('class="td-next"')
})

// #915·11: a sidebar group without an icon shows no empty tinted square; one with an icon keeps it
test('#915·11: the group icon box is there only when the group has an icon', () => {
  const html = readFileSync(resolve(root, 'dist/client/guide/start/index.html'), 'utf8')
  const summaries = [...html.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map((m) => m[1]!)
  const box = (title: string) => summaries.find((s) => s.includes(`>${title}<`))!.includes('td-group-icon')
  expect([box('Basics'), box('Tools'), box('Plain')]).toEqual([true, true, false])
})

test('#915·7: hero and features build a home page from the theme, with no JavaScript of their own', () => {
  const home = unscoped(readFileSync(resolve(root, 'dist/client/welcome/index.html'), 'utf8'))
  expect(home).toMatch(/<section class="td-hero"[^>]*>/)
  expect(home).toContain('<h1 class="td-hero-title">acme</h1>')
  expect(home).toContain('<p class="td-hero-tagline">Docs that ship nothing.</p>')
  expect(home).toContain('Read &amp; build.')
  expect(home).toMatch(/<a class="td-hero-action primary" href="\/guide\/start">Get started<\/a>/)
  expect(home).toMatch(/<a class="td-hero-action ghost" href="https:\/\/github.com\/acme\/x">GitHub<\/a>/)
  expect(home).toContain('<pre class="demo">demo</pre>')
  expect(home).toMatch(/<section class="td-features" aria-labelledby="td-features-title"[^>]*>\s*<h2 id="td-features-title">Why acme<\/h2>/)
  // a feature with a link is one: its title is the link (a whole-card target, by CSS)
  expect(home).toMatch(/<h3><a href="\/guide\/next">Typed<\/a><\/h3>/)
  expect(home).toMatch(/<h3>Fast<\/h3>/)
  // stateless: each compiles to no client code
  for (const part of ['hero', 'features']) expect(compile(readFileSync(resolve(import.meta.dirname, `../src/${part}.tscl`), 'utf8'), { file: `${part}.tscl`, target: 'client' }).code.trim(), part).toBe('export {}')
  // #1872 review: their styles are in the theme's layer, so a site's utilities on the tag win
  for (const part of ['hero', 'features']) expect((compile(readFileSync(resolve(import.meta.dirname, `../src/${part}.tscl`), 'utf8'), { file: `${part}.tscl`, target: 'server' }) as { css?: string }).css, part).toMatch(/^@scope [^{]+\{\s*(\/\*[^*]*\*\/\s*)?@layer components\.theme-docs \{/)
})

// #1872 review: ::: steps counts with the list's own numbers (start, value), and a file-tree glyph sits beside an item's
// first line, its text in a <p> (a loose list) or not
test('steps and file-tree styles', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../src/styles/theme.css'), 'utf8')
  expect(css).toMatch(/\.steps > ol > li::before \{[^}]*content: counter\(list-item\)/)
  expect(css).not.toContain('td-step')
  expect(css).toMatch(/\.file-tree li::before \{[^}]*position: absolute/)
  expect(css).toMatch(/\.file-tree li > p \{ margin: 0; \}/)
})

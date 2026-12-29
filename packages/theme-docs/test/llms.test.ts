// #50: llms.txt (and llms-full.txt) from the docs pages, as llmstxt.org describes.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { llmsFull, llmsTxt } from '../src/vite.js'

const dir = mkdtempSync(resolve(tmpdir(), 'theme-llms-'))
const write = (file: string, text: string) => { mkdirSync(resolve(dir, file, '..'), { recursive: true }); writeFileSync(resolve(dir, file), text) }
write('index.tscl', "<docs [title]=\"'Home'\"><h1>Home</h1></docs>\n")
write('guide/start.md', "---\ntitle: Getting started\ngroup: Introduction\norder: 1\ndescription: Install it and write a page.\n---\n@import pm from '~/components/pm.tscl'\n\n# Getting started\n\nRun `pnpm add clarusjs`.\n")
write('guide/forms.md', '---\ntitle: Forms\ngroup: Interactivity\ndescription: Two-way binding.\n---\n\n# Forms\n\nUse [(value)].\n')
write('guide/hidden.md', '---\ntitle: Secret\nsidebar: false\n---\n\n# Secret\n')
write('tour/[step].tscl', '<p>x</p>\n')
write('404.tscl', '<h1>Not found</h1>\n')
// A page kept out of search engines is kept out of llms.txt too (and the sidebar).
write('view/login.tscl', '<cl-head>\n  <meta name="robots" content="noindex" />\n</cl-head>\n<p>x</p>\n')
write('view/other.tscl', '<cl-head>\n  <meta content="noindex, nofollow" name="robots" />\n</cl-head>\n<p>x</p>\n') // attributes in either order

test('llms.txt: title, summary, then each sidebar group with its pages, linked, with their descriptions', () => {
  const text = llmsTxt(dir, { title: 'clarusjs', summary: 'A compiler for islands.', site: 'https://clarusjs.com' })
  expect(text).toBe(`# clarusjs

> A compiler for islands.

## Introduction

- [Getting started](https://clarusjs.com/guide/start): Install it and write a page.

## Interactivity

- [Forms](https://clarusjs.com/guide/forms): Two-way binding.

## Other pages

- [Home](https://clarusjs.com/)
`)
})

test('llms-full.txt: every listed page, Markdown pages as their Markdown (no frontmatter, no imports)', () => {
  const text = llmsFull(dir, { title: 'clarusjs', summary: 'A compiler for islands.', site: 'https://clarusjs.com' }, (href) => (href === '/' ? 'Home page text.' : ''))
  expect(text.startsWith('# clarusjs\n\n> A compiler for islands.\n')).toBe(true)
  expect(text).toContain('Source: https://clarusjs.com/guide/start\n\n# Getting started\n\nRun `pnpm add clarusjs`.')
  expect(text).not.toContain('@import')
  expect(text).not.toContain('description: Install')
  expect(text).toContain('Source: https://clarusjs.com/\n\nHome page text.') // a template page: its rendered text
  expect(text).not.toContain('Secret')
  expect(text).not.toContain('Not found')
})

test('without a site, links are root-relative', () => {
  expect(llmsTxt(dir, { title: 't' })).toContain('- [Forms](/guide/forms): Two-way binding.')
})

test('#916: a layout or error file (+layout.tscl, +error.tscl) is not a page: not in llms.txt', () => {
  const own = mkdtempSync(resolve(tmpdir(), 'theme-llms-plus-'))
  mkdirSync(resolve(own, 'tour'), { recursive: true })
  writeFileSync(resolve(own, 'tour/+layout.tscl'), '<slot />\n')
  writeFileSync(resolve(own, 'tour/+error.tscl'), '<p>oops</p>\n')
  writeFileSync(resolve(own, 'tour/intro.md'), '---\ntitle: Intro\n---\n\n# Intro\n')
  const text = llmsTxt(own, { title: 't' })
  expect(text).toContain('[Intro](/tour/intro)')
  expect(text).not.toMatch(/\+layout|\+error/)
})

test('#916: llms-full.txt writes a Markdown page\'s HTML paragraphs (the lead) as Markdown, not raw HTML', () => {
  const own = mkdtempSync(resolve(tmpdir(), 'theme-llms-html-'))
  writeFileSync(resolve(own, 'page.md'), '---\ntitle: Page\n---\n\n# Page\n\n<p class="td-lead">Use <code>a &amp; b</code>, <strong>always</strong>, see <a href="/x">this</a>.</p>\n\nText.\n')
  const text = llmsFull(own, { title: 't' }, () => '')
  expect(text).toContain('Use `a & b`, **always**, see [this](/x).')
  expect(text).not.toContain('<p class=')
})

test('#916: an HTML paragraph inside a code sample stays as written', () => {
  const own = mkdtempSync(resolve(tmpdir(), 'theme-llms-fence-'))
  writeFileSync(resolve(own, 'page.md'), '---\ntitle: Page\n---\n\n# Page\n\n```html\n<p class="x">Hi <b>there</b></p>\n```\n')
  expect(llmsFull(own, { title: 't' }, () => '')).toContain('<p class="x">Hi <b>there</b></p>')
})

test('#916 review: only a +file is left out; a page inside a +folder is a page (the router takes it)', () => {
  const own = mkdtempSync(resolve(tmpdir(), 'theme-llms-plusdir-'))
  mkdirSync(resolve(own, '+examples'), { recursive: true })
  writeFileSync(resolve(own, '+examples/intro.md'), '---\ntitle: Example intro\n---\n\n# Example intro\n')
  writeFileSync(resolve(own, '+examples/+layout.tscl'), '<slot />\n')
  const text = llmsTxt(own, { title: 't' })
  expect(text).toContain('[Example intro](/+examples/intro)')
  expect(text).not.toContain('+layout')
})

test('#916 review: code samples in longer, indented or tilde fences stay as written, whatever closes them', () => {
  const own = mkdtempSync(resolve(tmpdir(), 'theme-llms-fences-'))
  const html = '<p class="x">Hi <b>there</b></p>'
  writeFileSync(resolve(own, 'page.md'), [
    '---', 'title: Page', '---', '', '# Page', '',
    '````md', '```', html, '```', html, '````', '',
    '  ```html', '  ' + html, '  ```', '',
    '~~~html', html, '```', html, '~~~', '',
    '<p>After <b>all</b></p>', '',
  ].join('\n'))
  const text = llmsFull(own, { title: 't' }, () => '')
  expect(text.split(html).length - 1).toBe(5) // every copy in a fence, as written
  expect(text).toContain('  ' + html)
  expect(text).toContain('After **all**')
})

test('#916 review: code with backticks in it gets a longer delimiter, so the span stays one span', () => {
  const own = mkdtempSync(resolve(tmpdir(), 'theme-llms-ticks-'))
  writeFileSync(resolve(own, 'page.md'), '---\ntitle: Page\n---\n\n# Page\n\n<p>Write <code>```mermaid</code> or <code>a`b</code> or <code>x</code>.</p>\n')
  expect(llmsFull(own, { title: 't' }, () => '')).toContain('Write ```` ```mermaid ```` or ``a`b`` or `x`.')
})

test('#2032 review: a code span\'s entities are decoded before its delimiter is chosen, and kept from later decoding', () => {
  const d = mkdtempSync(resolve(tmpdir(), 'theme-llms-code-'))
  writeFileSync(resolve(d, 'a.md'), '# A\n\n<p>Tick <code>&#96;</code>, <code>&amp;lt;b&amp;gt;</code> and &mdash; <code>x&lt;br&gt;y</code></p>\n')
  const text = llmsFull(d, { title: 't', site: 'https://x.dev' }, () => '')
  expect(text).toContain('Tick `` ` ``, `&lt;b&gt;` and — `x<br>y`')
})

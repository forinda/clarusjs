// Pages read from their source files: titles, hidden pages, dates and components (#2033–#2037).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { readPages, sectionsOf } from '../src/vite.js'

const site = (files: Record<string, string>) => {
  const dir = mkdtempSync(resolve(tmpdir(), 'theme-pages-'))
  for (const [p, text] of Object.entries(files)) { mkdirSync(resolve(dir, p, '..'), { recursive: true }); writeFileSync(resolve(dir, p), text) }
  return dir
}
const page = (main: string, head = '') => `<!doctype html><html><head><title>T</title>${head}</head><body><main class="td-content" id="td_content">${main}</main></body></html>`

test('#2034 robots none (noindex, nofollow) keeps a page out of search and the sidebar, as the sitemap does', () => {
  for (const meta of ['<meta name="robots" content="none">', '<meta content="NOINDEX" name=ROBOTS>', "<meta name='robots' content='nofollow, none'>"]) {
    expect(sectionsOf(page('<h1 id="a">Secret</h1><p>x</p>', meta), '/a'), meta).toEqual([])
    const dir = site({ 'guide/secret.tscl': `<cl-head>${meta}</cl-head>\n<h1>Secret</h1>\n` })
    expect(readPages(dir).find((p) => p.href === '/guide/secret')?.hidden, meta).toBe(true)
  }
  // Not a robots tag, or not a no
  for (const meta of ['<meta name="googlebot" content="noindex">', '<meta name="robots" content="index, follow">', '<meta name="description" content="noindex is a word">']) {
    expect(sectionsOf(page('<h1 id="a">Kept</h1><p>x</p>', meta), '/a'), meta).not.toEqual([])
    const dir = site({ 'guide/kept.tscl': `<cl-head>${meta}</cl-head>\n<h1>Kept</h1>\n` })
    expect(readPages(dir).find((p) => p.href === '/guide/kept')?.hidden, meta).toBeUndefined()
  }
})

test('#2034 a commented-out noindex keeps the page in search and the sidebar (the sitemap ignores comments, #1957)', () => {
  expect(sectionsOf(page('<h1 id="a">Kept</h1><p>x</p>', '<!-- <meta name="robots" content="noindex"> -->'), '/a')).not.toEqual([])
  for (const text of ['<!-- <meta name="robots" content="noindex"> -->\n<h1>Kept</h1>\n', '{{-- <cl-head><meta name="robots" content="noindex"></cl-head> --}}\n<h1>Kept</h1>\n']) {
    const dir = site({ 'guide/kept.tscl': text })
    expect(readPages(dir).find((p) => p.href === '/guide/kept')?.hidden, text).toBeUndefined()
  }
})

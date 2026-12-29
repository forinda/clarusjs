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

test('#2033 a title taken from a Markdown h1 is its text: no {#id} or attributes, no Markdown, not a # line in code or frontmatter', () => {
  const dir = site({
    'guide/start.md': '# Getting started {#start}\n\nText.\n',
    'guide/use.md': '# The `[use]` directive and **actions**, _really_ [linked](/x) ~~not~~ \\*kept\\* snake_case_name #\n',
    'guide/install.md': '```sh\n# install the deps\npnpm i\n```\n\n~~~\n# not this either\n~~~\n\n# Install\n',
    'guide/meta.md': '---\n# a YAML comment\ndescription: x\n---\n\n# Meta {.wide since=1.0}\n',
    'guide/holes.md': '# Holes: {{ value }}\n',
  })
  const title = (href: string) => readPages(dir).find((p) => p.href === href)?.title
  expect(title('/guide/start')).toBe('Getting started')
  expect(title('/guide/use')).toBe('The [use] directive and actions, really linked not *kept* snake_case_name')
  expect(title('/guide/install')).toBe('Install')
  expect(title('/guide/meta')).toBe('Meta')
  expect(title('/guide/holes')).toBe('Holes: {{ value }}') // not attributes
  // #2033 review: a backtick line with a backtick in its info string opens no fence (CommonMark): the h1 after it counts
  expect(readPages(site({ 'reference.md': '```foo`bar\n\n# Install\n' })).find((p) => p.href === '/reference')?.title).toBe('Install')
  // A fence closes only on the same character, at least as long, nothing after it; an unclosed one runs to the end
  expect(readPages(site({ 'a.md': '````\n```\n# not it\n~~~~\n# nor this\n````\n# Real\n' })).find((p) => p.href === '/a')?.title).toBe('Real')
  expect(readPages(site({ 'b.md': '~~~\n# hidden\n' })).find((p) => p.href === '/b')?.title).toBe('B')
})

test("#2035 'Last updated' is written in the site's language (config.lang); English without one, or with a tag no locale knows", async () => {
  const { updatedOf } = await import('../src/nav.ts')
  const at = (lang?: string) => updatedOf({ brand: { text: 'x' }, ...(lang ? { lang } : {}), sections: [], pages: [{ href: '/a', title: 'A', file: 'a.md', updated: 1700000000 }] } as never, '/a')?.text
  const date = new Date(1700000000_000)
  const fmt = (lang: string) => date.toLocaleDateString(lang, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
  expect(at('fr')).toBe(fmt('fr'))
  expect(at('fr')).not.toBe(fmt('en-US'))
  expect(at('de-CH')).toBe(fmt('de-CH'))
  expect(at()).toBe('Nov 14, 2023')
  expect(at('not a tag!')).toBe('Nov 14, 2023')
  // #2035 review: a well-formed tag no locale supports is English too, not the machine's own locale (seen with LANG=de_DE)
  expect(at('zz-ZZ')).toBe('Nov 14, 2023')
})

test("#2037 a part name Object.prototype has (toString, constructor) isn't a part: eject and components say so", async () => {
  const { ejected, eject } = await import('../src/eject.js')
  const { themeDocs } = await import('../src/vite.js')
  for (const key of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
    expect(() => ejected(key), key).toThrow(/isn't a part of the theme/)
    expect(() => eject(key, site({})), key).toThrow(/isn't a part of the theme/)
    const plugin = themeDocs({ components: JSON.parse(`{"${key}": "/src/x.tscl"}`) }) as any
    expect(() => plugin.configResolved({ root: process.cwd(), logger: { warn() {} } }), key).toThrow(/isn't a part of the theme/)
  }
})

test('#2037 components given as an absolute file path (fileURLToPath(new URL(…, import.meta.url))) is found; /src/… stays the root\'s', async () => {
  const { themeDocs } = await import('../src/vite.js')
  const root = site({ 'src/theme/footer.tscl': '<footer><slot /></footer>\n' })
  const resolved = (footer: string) => themeDocs({ components: { footer } }) as any
  expect(() => resolved(resolve(root, 'src/theme/footer.tscl')).configResolved({ root, logger: { warn() {} } })).not.toThrow()
  expect(() => resolved('/src/theme/footer.tscl').configResolved({ root, logger: { warn() {} } })).not.toThrow()
  expect(() => resolved('/nowhere/footer.tscl').configResolved({ root, logger: { warn() {} } })).toThrow(/no file at \/nowhere\/footer\.tscl/)
})

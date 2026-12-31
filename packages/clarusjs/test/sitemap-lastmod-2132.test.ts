// #2132: a page's sitemap lastmod is the last commit that changed its content: commits listed in .git-blame-ignore-revs
// (mechanical ones) and pure renames don't count; a folder behind a symlink is read where it really is; a page's
// .load.ts counts with it; a shallow clone gives no git dates (one date everywhere would be wrong), with a warning.
import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import { gitDates, isShallow, sitemapFiles } from '../src/vite/sitemap.ts'
import clarusjs from '../src/vite/plugin.ts'

const git = (root: string, cmd: string, date?: string) => execSync(`git ${cmd}`, {
  cwd: root, stdio: 'pipe', encoding: 'utf8',
  env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ...(date ? { GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } : {}) },
})
function repo() {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-2132-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  git(root, 'init -q')
  return { root, w, commit: (msg: string, date: string) => { git(root, 'add -A'); git(root, `commit -qm "${msg}"`, date); return git(root, 'rev-parse HEAD').trim() } }
}
const at = (iso: string) => Date.parse(iso) / 1000

test('a commit listed in .git-blame-ignore-revs dates nothing it modifies; a file it adds is still dated by it', () => {
  const { root, w, commit } = repo()
  w('src/pages/a.tscl', 'a'); commit('one', '2024-01-01T00:00:00Z')
  w('src/pages/a.tscl', 'a, reformatted'); w('src/pages/b.tscl', 'b')
  const sweep = commit('reformat', '2024-06-01T00:00:00Z')
  w('.git-blame-ignore-revs', `# mechanical\n${sweep}\n`); commit('ignore it', '2024-06-02T00:00:00Z')
  const dates = gitDates(root, 'src/pages')
  expect(dates.get(resolve(root, 'src/pages/a.tscl'))).toBe(at('2024-01-01T00:00:00Z'))
  expect(dates.get(resolve(root, 'src/pages/b.tscl'))).toBe(at('2024-06-01T00:00:00Z'))
}, 30_000)

test("git's blame.ignoreRevsFile names another file; an abbreviated hash is enough", () => {
  const { root, w, commit } = repo()
  w('src/pages/a.tscl', 'a'); commit('one', '2024-01-01T00:00:00Z')
  w('src/pages/a.tscl', 'a2'); const sweep = commit('sweep', '2024-06-01T00:00:00Z')
  w('.ignore-revs', `${sweep.slice(0, 10)}\n`); git(root, 'config blame.ignoreRevsFile .ignore-revs')
  expect(gitDates(root, 'src/pages').get(resolve(root, 'src/pages/a.tscl'))).toBe(at('2024-01-01T00:00:00Z'))
}, 30_000)

test('a pure rename keeps the date of the content; a rename with changes is a change', () => {
  const { root, w, commit } = repo()
  w('src/pages/old.tscl', 'the same text, long enough for git to see a rename'); w('src/pages/x.tscl', 'x x x x x x x x x x x x x x x x x x')
  commit('one', '2024-01-01T00:00:00Z')
  git(root, 'mv src/pages/old.tscl src/pages/new.tscl'); git(root, 'mv src/pages/x.tscl src/pages/y.tscl')
  w('src/pages/y.tscl', 'x x x x x x x x x x x x x x x x x x and more')
  commit('move', '2024-06-01T00:00:00Z')
  const dates = gitDates(root, 'src/pages')
  expect(dates.get(resolve(root, 'src/pages/new.tscl'))).toBe(at('2024-01-01T00:00:00Z'))
  expect(dates.get(resolve(root, 'src/pages/y.tscl'))).toBe(at('2024-06-01T00:00:00Z'))
}, 30_000)

test('a folder behind a symlink is read where it really is, keyed by the path the build uses', () => {
  const { root, w, commit } = repo()
  w('lib/errors/E1.md', '# E1'); commit('one', '2024-02-02T00:00:00Z')
  mkdirSync(resolve(root, 'node_modules/pkg'), { recursive: true })
  symlinkSync(resolve(root, 'lib/errors'), resolve(root, 'node_modules/pkg/errors'), 'junction')
  expect(gitDates(root, 'node_modules/pkg/errors').get(resolve(root, 'node_modules/pkg/errors/E1.md'))).toBe(at('2024-02-02T00:00:00Z'))
}, 30_000)

test('a shallow clone is told apart', () => {
  const { root, w, commit } = repo()
  w('a.txt', 'a'); commit('one', '2024-01-01T00:00:00Z')
  w('a.txt', 'b'); commit('two', '2024-02-01T00:00:00Z')
  const clone = mkdtempSync(resolve(tmpdir(), 'clarus-2132-shallow-'))
  execSync(`git clone -q --depth 1 ${pathToFileURL(root).href} "${clone}/c"`, { stdio: 'pipe' })
  expect(isShallow(`${clone}/c`)).toBe(true)
  expect(isShallow(root)).toBe(false)
}, 30_000)

test('a sitemap index dates each sitemap by its newest page', () => {
  const pages = [{ path: '/a', lastmod: at('2024-01-01T00:00:00Z') }, { path: '/b', lastmod: at('2024-03-01T00:00:00Z') }, { path: '/c', lastmod: undefined }]
  const index = sitemapFiles('https://x.test', '/', pages, 2).at(-1)!
  expect(index.xml).toContain('<sitemap><loc>https://x.test/sitemap-1.xml</loc><lastmod>2024-03-01</lastmod></sitemap>')
  expect(index.xml).toContain('<sitemap><loc>https://x.test/sitemap-2.xml</loc></sitemap>')
})

test("vite build: a page's .load.ts counts with it; a shallow clone writes no git dates and says why", async () => {
  const { root, w, commit } = repo()
  w('src/pages/index.tscl', '<h1>Home</h1>')
  w('src/pages/post.tscl', '@input title: string\n<h1>{{ title }}</h1>')
  w('src/pages/post.load.ts', "export const load = () => ({ title: 'one' })\n")
  commit('one', '2024-01-01T00:00:00Z')
  w('src/pages/post.load.ts', "export const load = () => ({ title: 'two' })\n"); commit('data', '2024-04-04T00:00:00Z')
  const link = (dir: string) => { mkdirSync(resolve(dir, 'node_modules'), { recursive: true }); symlinkSync(resolve(import.meta.dirname, '..'), resolve(dir, 'node_modules/clarusjs'), 'junction') }
  const warnings: string[] = []
  const logger = { info() {}, warn(m: string) { warnings.push(m) }, warnOnce(m: string) { warnings.push(m) }, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const build = (dir: string) => createBuilder({ root: dir, configFile: false, customLogger: logger, plugins: [clarusjs({ site: { url: 'https://example.com' } })] }).then((b) => b.buildApp())
  link(root)
  await build(root)
  const xml = readFileSync(resolve(root, 'dist/client/sitemap.xml'), 'utf8')
  expect(xml).toContain('<loc>https://example.com/post</loc><lastmod>2024-04-04</lastmod>')
  expect(xml).toContain('<loc>https://example.com/</loc><lastmod>2024-01-01</lastmod>')
  const clone = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-2132-ci-')), 'site')
  execSync(`git clone -q --depth 1 ${pathToFileURL(root).href} "${clone}"`, { stdio: 'pipe' })
  link(clone)
  await build(clone)
  expect(readFileSync(resolve(clone, 'dist/client/sitemap.xml'), 'utf8')).not.toContain('<lastmod>')
  expect(warnings.join('\n')).toContain("sitemap: this is a shallow clone, so the pages' git dates would all be its one commit's: none are written. Clone the full history (actions/checkout's fetch-depth: 0)")
}, 180_000)

test('review: one file, not a folder, is dated too (the docs site dates its changelog so)', () => {
  const { root, w, commit } = repo()
  w('pkg/CHANGELOG.md', '# 1'); w('pkg/other.md', 'o'); commit('one', '2024-01-01T00:00:00Z')
  w('pkg/other.md', 'o2'); commit('two', '2024-05-05T00:00:00Z')
  const file = resolve(root, 'pkg/CHANGELOG.md')
  const dates = gitDates(root, file)
  expect(dates.get(file)).toBe(at('2024-01-01T00:00:00Z'))
  expect(dates.has(resolve(root, 'pkg/other.md'))).toBe(false)
}, 30_000)

test('review: a file moved unchanged into the folder (or the one file asked for) keeps the date it had outside', () => {
  const { root, w, commit } = repo()
  w('old/location.md', 'content'); w('pages/other.md', 'o'); commit('one', '2024-01-01T00:00:00Z')
  git(root, 'mv old/location.md pages/entered.md'); commit('move in', '2024-02-01T00:00:00Z')
  w('pages/a.md', 'a'); commit('a', '2024-03-01T00:00:00Z')
  git(root, 'mv pages/a.md pages/b.md'); commit('rename', '2024-04-01T00:00:00Z')
  const dates = gitDates(root, 'pages')
  expect(dates.get(resolve(root, 'pages/entered.md'))).toBe(at('2024-01-01T00:00:00Z'))
  expect(dates.get(resolve(root, 'pages/b.md'))).toBe(at('2024-03-01T00:00:00Z'))
  expect(dates.has(resolve(root, 'old/location.md'))).toBe(false) // outside the folder: not listed
  expect([...gitDates(root, 'pages/entered.md')]).toEqual([[resolve(root, 'pages/entered.md'), at('2024-01-01T00:00:00Z')]])
  expect(gitDates(root, 'pages/b.md').get(resolve(root, 'pages/b.md'))).toBe(at('2024-03-01T00:00:00Z'))
}, 30_000)

#!/usr/bin/env node
// clarusjs-docs-versions: versioned docs (versions.js). Run from the docs site's folder (where versions.json is).
//
//   clarusjs-docs-versions snapshot <tag>            build that release's docs under <base>v<version>/, marked and
//                                                    checked, packed into .versions/docs-v<version>.tar.gz
//   clarusjs-docs-versions snapshot --missing        every release not archived yet (the release workflow's step)
//     --upload                                       attach each to its GitHub release (gh) and list it in versions.json
//     --base /docs/                                  the site's base path, if it has one
//   clarusjs-docs-versions fetch [--from <dir>]      after the site's build: unpack the served archives into it, and
//                                                    write the _redirects lines (each version's 404, retired ones)
//   clarusjs-docs-versions list                      each archived version, its tag, and whether it's served
// @see https://clarusjs.com/docs-sites/versioned-docs
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { archivePaths, assetName, downloadUrl, lineOf, linkArchived, linkLatest, linkSiblings, markMenu, markNewer, markSnapshot, newestOf, pagePath, plan, settingsOf, toArchive } from './versions.js'

const site = process.cwd()
const listFile = join(site, 'versions.json')
const args = process.argv.slice(2)
/** @param {string} name */
const flag = (name) => args.includes(name)
/** @param {string} name */
const value = (name) => (flag(name) ? args[args.indexOf(name) + 1] : undefined)

/** @param {string} cmd @param {string[]} a @param {string} [cwd] */
const run = (cmd, a, cwd = site) => execFileSync(cmd, a, { cwd, stdio: 'inherit' })
/** @param {string} cmd @param {string[]} a */
const read = (cmd, a) => execFileSync(cmd, a, { cwd: site, encoding: 'utf8' }).trim()

// --help and --version first, anywhere (#2249): the usage is this file's header
if (flag('-h') || flag('--help')) {
  const own = readFileSync(new URL(import.meta.url), 'utf8').split('\n')
  console.log(own.slice(2, own.findIndex((l) => l.startsWith('// @see'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'))
  process.exit(0)
}
if (flag('-v') || flag('--version')) {
  console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version)
  process.exit(0)
}
if (!existsSync(listFile)) {
  console.error(`clarusjs-docs-versions: no versions.json in ${site}: run this from the docs site's folder`)
  process.exit(1)
}
/** @type {import('./versions.js').VersionsFile} */
const file = JSON.parse(readFileSync(listFile, 'utf8'))
const settings = settingsOf(file, repositoryOf(site))
const listed = file.versions ?? []

try {
  if (args[0] === 'snapshot') snapshotCommand()
  else if (args[0] === 'fetch') await fetchCommand()
  else if (args[0] === 'list') listCommand()
  else fail('usage: clarusjs-docs-versions snapshot <tag> | snapshot --missing [--upload] [--base /x/] | fetch [--from <dir>] | list')
} catch (e) {
  // Thrown, not exited where it happened, so a snapshot's finally removes its worktree first
  console.error(`clarusjs-docs-versions: ${e instanceof Error ? e.message : e}`)
  process.exitCode = 1
}

function listCommand() {
  const { served, retired } = plan(file)
  console.log(`live: ${file.latest ?? '(unknown until snapshot --missing --upload)'}`)
  for (const a of listed) {
    const r = retired.find((x) => x.version === a.version)
    const status = served.includes(a.version) ? 'served' : `retired${a.retired ? '' : ' (by lines, minors or keep)'}, redirects to ${r?.to ? `/v${r.to}/` : 'the latest docs'}`
    console.log(`v${a.version.padEnd(8)} ${a.tag.padEnd(24)} ${status}`)
  }
}

function snapshotCommand() {
  const tag = args.slice(1).find((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--base')
  const [before, after] = settings.tag.split('{version}')
  const tags = read('git', ['tag', '-l']).split('\n')
  const newest = newestOf(tags, settings)
  const todo = flag('--missing')
    ? toArchive(tags, settings, listed)
    : tag
      ? [{ version: lineOf(tag.slice(before?.length, tag.length - (after?.length ?? 0)), settings, newest[0]), tag }]
      : fail('snapshot: name a tag, or --missing')
  // The newest release, so deploys apply lines, minors and keep without git tags
  if (flag('--upload') && newest.length && file.latest !== newest.join('.')) {
    file.latest = newest.join('.')
    writeFileSync(listFile, JSON.stringify({ ...file, versions: listed }, null, 2) + '\n')
  }
  if (!todo.length) console.log('Nothing to archive.')
  for (const v of todo) {
    const archive = snapshot(v, value('--base') ?? '/')
    console.log(`${v.tag}: ${relative(site, archive)}`)
    if (!flag('--upload')) continue
    run('gh', ['release', 'upload', v.tag, archive, '--clobber'])
    // Keeps what the entry already had (its own build and out)
    const versions = [{ ...listed.find((a) => a.version === v.version), ...v }, ...listed.filter((a) => a.version !== v.version)]
    versions.sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }))
    listed.splice(0, listed.length, ...versions)
    writeFileSync(listFile, JSON.stringify({ ...file, versions: listed }, null, 2) + '\n')
  }
}

/**
 * Builds one release's docs in a worktree, marks every page, checks no link leaves it, packs it.
 * @param {import('./versions.js').Archived} v
 * @param {string} siteBase
 */
function snapshot({ version, tag }, siteBase) {
  // An entry listed by hand can bring its own build and out (a release built by another tool)
  const entry = listed.find((a) => a.version === version)
  const base = `${siteBase}v${version}/`
  const repo = read('git', ['rev-parse', '--show-toplevel'])
  const tree = mkdtempSync(join(tmpdir(), 'docs-version-'))
  try {
    run('git', ['worktree', 'add', '--detach', tree, tag], repo)
    const dir = join(tree, relative(repo, site))
    const pm = packageManager(tree)
    run('sh', ['-c', file.install ?? pm.install], tree)
    run('sh', ['-c', (entry?.build ?? file.build ?? pm.build).replaceAll('{base}', base)], dir)
    const out = join(dir, entry?.out ?? settings.out)
    /** @type {Set<string>} */
    const escaping = new Set()
    for (const f of readdirSync(out, { recursive: true, encoding: 'utf8' })) {
      if (!f.endsWith('.html')) continue
      const rel = f.replaceAll('\\', '/')
      const html = markSnapshot(readFileSync(join(out, f), 'utf8'), { version, path: pagePath(rel), base: siteBase, name: file.name })
      // Every root-relative link stays in the snapshot, except the banner's (to the latest docs) and a canonical link
      // (for search engines, not followed)
      const followed = html.replace(/<div class="old-version-banner"[\s\S]*?<\/div>/, '').replace(/<link rel="canonical"[^>]*>/g, '')
      for (const [, url] of followed.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
        if (!url?.startsWith(base) && !url?.startsWith('//')) escaping.add(`${rel}: ${url}`)
      }
      writeFileSync(join(out, f), html)
    }
    if (escaping.size) {
      fail(`${tag}: ${escaping.size} links leave ${base}, so its docs don't build under a base; archive later releases ("from" in versions.json). E.g.\n  ${[...escaping].slice(0, 5).join('\n  ')}`)
    }
    mkdirSync(join(site, '.versions'), { recursive: true })
    const archive = join(site, '.versions', assetName(version))
    run('tar', ['-czf', archive, '-C', out, '.'])
    return archive
  } finally {
    rmSync(tree, { recursive: true, force: true })
    run('git', ['worktree', 'prune'], repo)
  }
}

async function fetchCommand() {
  const from = value('--from')
  const siteBase = value('--base') ?? '/'
  // Vercel (clarusjs's adapter: 'vercel') reads .vercel/output, made from the build: _redirects lines and clean URLs
  // are routes and overrides in its config.json, so they go there. Any other host: the built folder and _redirects.
  const vercel = join(site, '.vercel/output/config.json')
  const onVercel = existsSync(vercel)
  const out = onVercel ? join(site, '.vercel/output/static', `.${siteBase}`) : join(site, settings.out)
  if (!existsSync(out)) fail(`${out} doesn't exist: build the site first`)
  /** @type {{ routes: object[], overrides: Record<string, { path: string }> }} */
  const config = onVercel ? JSON.parse(readFileSync(vercel, 'utf8')) : { routes: [], overrides: {} }
  /** @type {object[]} */ const redirects = []
  /** @type {object[]} */ const notFound = []
  /** @param {string} v */
  const re = (v) => `^${siteBase}v${v.replaceAll('.', '\\.')}`
  const { served, retired } = plan(file)
  /** @type {Map<string, Set<string>>} each served version's pages, for linkArchived */
  const pages = new Map()
  for (const { version, to } of retired) {
    // Old links and bookmarks go on to the same page: in its major's archive if served (/v2.3/x → /v2/x), else the
    // latest docs
    const target = to ? `${siteBase}v${to}/` : siteBase
    if (onVercel) redirects.push({ src: `${re(version)}(?:/(.*))?$`, status: 301, headers: { Location: `${target}$1` } })
    else appendFileSync(join(out, '_redirects'), `${siteBase}v${version}/* ${target}:splat 301\n`)
    console.log(`v${version}: retired, redirected to ${to ? `/v${to}/` : 'the latest docs'}`)
  }
  for (const entry of listed.filter((a) => served.includes(a.version))) {
    const { version } = entry
    const archive = from ? resolve(from, assetName(version)) : join(site, '.versions', assetName(version))
    if (!from) {
      const url = downloadUrl(settings, entry)
      const bytes = await download(url)
      mkdirSync(dirname(archive), { recursive: true })
      writeFileSync(archive, bytes)
    }
    const dir = join(out, `v${version}`)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    run('tar', ['-xzf', archive, '-C', dir])
    // Files only: a folder with no index.html of its own is no page (#1741 review)
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => relative(dir, join(e.parentPath, e.name)).replaceAll('\\', '/'))
    pages.set(version, archivePaths(files))
    // A page that didn't exist yet in that version: its own 404 (hosts serve files first, so only missing ones)
    if (onVercel) {
      notFound.push({ src: `${re(version)}/.*`, status: 404, dest: `${siteBase}v${version}/404.html` })
      for (const f of files) {
        const rel = `${siteBase.slice(1)}v${version}/${f}`
        if (rel.endsWith('/index.html')) config.overrides[rel] = { path: rel.replace(/\/index\.html$/, '') }
      }
    } else appendFileSync(join(out, '_redirects'), `${siteBase}v${version}/* ${siteBase}v${version}/404.html 404\n`)
    console.log(`v${version} (${entry.tag})`)
  }
  // The live pages' links into the archives (the version menu's), to pages each archive has; and each archived page's
  // banner link to the latest docs, to a page they have (#1750)
  // Files only, as for the archives: a folder with no index.html is no page (#1774 review)
  const all = readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => relative(out, join(e.parentPath, e.name)).replaceAll('\\', '/'))
  const versions = new Set(listed.map((a) => a.version))
  const versionOf = (/** @type {string} */ rel) => /^v([^/]+)\//.exec(rel)?.[1] ?? ''
  const archived = (/** @type {string} */ rel) => pages.has(versionOf(rel))
  const live = archivePaths(all.filter((rel) => !archived(rel)))
  // Served versions, newest first (versions.json's order): an archived menu gets those newer than its own (#915)
  const order = listed.map((a) => a.version).filter((v) => served.includes(v))
  const newerThan = (/** @type {string} */ v) => order.slice(0, Math.max(0, order.indexOf(v)))
  for (const rel of all) {
    if (!rel.endsWith('.html')) continue
    const html = readFileSync(join(out, rel), 'utf8')
    // An archived page's version menu: out of its own base, its own entry no longer "latest" (a latest entry before
    // it), the versions archived since it listed, then to pages each version has, as the live pages' are
    const linked = archived(rel)
      ? linkArchived(markNewer(markMenu(linkLatest(linkSiblings(html, siteBase, versionOf(rel), versions), siteBase, live), siteBase, versionOf(rel)), siteBase, versionOf(rel), newerThan(versionOf(rel))), siteBase, pages, versionOf(rel))
      : linkArchived(html, siteBase, pages)
    if (linked !== html) writeFileSync(join(out, rel), linked)
  }
  if (!onVercel) return
  // Retired versions first (before the filesystem); each version's 404 before the site's own
  const error = config.routes.findIndex((r) => 'handle' in r && r.handle === 'error')
  config.routes.splice(error < 0 ? config.routes.length : error + 1, 0, ...notFound)
  config.routes.unshift(...redirects)
  writeFileSync(vercel, JSON.stringify(config, null, 2))
}

/** The install and build commands, from the lockfile at the repository's root. @param {string} root */
function packageManager(root) {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return { install: 'pnpm install --frozen-lockfile', build: 'pnpm run build --base {base}' }
  if (existsSync(join(root, 'yarn.lock'))) return { install: 'yarn install --immutable', build: 'yarn run build --base {base}' }
  if (existsSync(join(root, 'bun.lock')) || existsSync(join(root, 'bun.lockb'))) return { install: 'bun install --frozen-lockfile', build: 'bun run build --base {base}' }
  return { install: 'npm ci', build: 'npm run build -- --base {base}' }
}

/** package.json's repository, from the site's folder up. @param {string} dir @returns {string | undefined} */
function repositoryOf(dir) {
  for (let d = dir; ; d = dirname(d)) {
    const pkg = join(d, 'package.json')
    if (existsSync(pkg)) {
      const r = JSON.parse(readFileSync(pkg, 'utf8')).repository
      if (r) return typeof r === 'string' ? r : r.url
    }
    if (dirname(d) === d) return undefined
  }
}

/** @param {string} message @returns {never} */
function fail(message) {
  throw new Error(message)
}

/**
 * An archive's bytes: 30 seconds per try, and one more try after a failure or a 5xx (a deploy shouldn't fail or hang
 * on one bad response from the host).
 * @param {string} url
 */
async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (res.ok) return Buffer.from(await res.arrayBuffer())
      if (res.status < 500 || attempt === 2) fail(`${url}: ${res.status}`)
    } catch (e) {
      if (attempt === 2) throw e
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
}

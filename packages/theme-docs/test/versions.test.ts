import { expect, test } from 'vitest'
import { archivedGuard, archivePaths, downloadUrl, LATEST_GUARD, lineOf, linkArchived, linkLatest, linkSiblings, markMenu, markNewer, markSnapshot, pagePath, plan, settingsOf, toArchive } from '../src/versions.js'

const page = (head: string, body = '<main>Lists</main>') =>
  `<!doctype html><html lang="en"><head><title>Lists</title>${head}</head><body class="x">${body}</body></html>`
const opts = { version: '0.19', path: '/guide/lists', base: '/', name: 'clarusjs' }

test('an archived page says which version it is and links to the same page in the latest docs, right after <body>', () => {
  const out = markSnapshot(page(''), opts)
  expect(out).toMatch(/<body class="x"><div class="old-version-banner" role="note"/)
  expect(out).toContain("You're reading the docs for clarusjs 0.19.")
  expect(out).toContain('<a href="/guide/lists" target="_self">Same page in the latest docs</a>')
  expect(markSnapshot(page(''), { ...opts, name: undefined })).toContain("You're reading the docs for version 0.19.")
})

test('its canonical link is the latest page (its own, without the version), and it is noindex', () => {
  const out = markSnapshot(page('<link rel="canonical" href="https://clarusjs.com/v0.19/guide/lists">'), opts)
  expect(out.match(/rel="canonical"/g)).toHaveLength(1)
  expect(out).toContain('<link rel="canonical" href="https://clarusjs.com/guide/lists">')
  expect(out).toContain('<meta name="robots" content="noindex">')
  // No canonical of its own (no site address): none is made up
  expect(markSnapshot(page(''), opts)).not.toContain('rel="canonical"')
})

test('under a base (/docs/): the banner and canonical point at the latest page under it', () => {
  const based = { ...opts, base: '/docs/' }
  const out = markSnapshot(page('<link rel="canonical" href="https://x.dev/docs/v0.19/guide/lists">'), based)
  expect(out).toContain('<a href="/docs/guide/lists" target="_self">')
  expect(out).toContain('<link rel="canonical" href="https://x.dev/docs/guide/lists">')
})

test('a page another generator built (VitePress: robots meta, .html paths, an #app root): one robots meta, a clean canonical, a banner its router leaves alone', () => {
  const vp = (file: string) =>
    '<!DOCTYPE html><html lang="en-US" dir="ltr"><head><meta charset="utf-8"><title>Adapters | KickJS</title>' +
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">' +
    `<link rel="canonical" href="https://kickjs.app/v9/${file}"></head><body><div id="app"><a href="/v9/guide/x.html">x</a></div></body></html>`
  const mark = (file: string) => markSnapshot(vp(file), { version: '9', path: pagePath(file), base: '/', name: 'KickJS' })
  const out = mark('guide/adapters.html')
  expect(out.match(/<meta name="robots"/g)).toHaveLength(1)
  expect(out).toContain('<meta name="robots" content="noindex">')
  expect(out).toContain('<link rel="canonical" href="https://kickjs.app/guide/adapters">')
  expect(mark('guide/index.html')).toContain('<link rel="canonical" href="https://kickjs.app/guide">')
  expect(mark('index.html')).toContain('<link rel="canonical" href="https://kickjs.app/">')
  // VitePress's router takes over same-origin link clicks anywhere in the window, except links with a target
  expect(out).toContain('<body><div class="old-version-banner" role="note"')
  expect(out).toContain('<a href="/guide/adapters" target="_self">Same page in the latest docs</a>')
})

test('robots-like text in a script or comment is data, not a robots meta: it stays (#1512)', () => {
  const script = `<script>const tpl = '<meta name="robots" content="index">'</script>`
  const comment = '<!-- <meta name="robots" content="index"> -->'
  const out = markSnapshot(page(script + comment + '<meta name="robots" content="index">', script), opts)
  expect(out.split(script)).toHaveLength(3)
  expect(out).toContain(comment)
  expect(out.match(/<meta name="robots"/g)).toHaveLength(4) // 2 scripts, 1 comment, the noindex
})

test('a client-navigation fragment (a <body> without <head>) gets the banner, nothing else; marking twice changes nothing', () => {
  const frag = markSnapshot('<title>Lists</title><body><main></main>', opts)
  expect(frag).toContain('<body><div class="old-version-banner"')
  expect(frag).not.toContain('noindex')
  const once = markSnapshot(page(''), opts)
  expect(markSnapshot(once, opts)).toBe(once)
})

test('a page\'s path comes from its file in the snapshot', () => {
  expect(pagePath('index.html')).toBe('/')
  expect(pagePath('guide/lists/index.html')).toBe('/guide/lists')
  expect(pagePath('guide/lists/index.frag.html')).toBe('/guide/lists')
  expect(pagePath('404.html')).toBe('/')
  expect(pagePath('releases.html')).toBe('/releases')
})

test('which versions to archive: the latest patch of each line from `from`, below the newest release, not listed yet', () => {
  const s = settingsOf({ tag: 'clarusjs@{version}', from: '0.19.0' })
  const tags = ['clarusjs@0.18.0', 'clarusjs@0.19.0', 'clarusjs@0.19.1', 'clarusjs@0.20.0', 'clarusjs@0.21.0-beta.1', 'clarusjs@0.21.0', '@clarusjs/ui@0.3.0']
  expect(toArchive(tags, s, [])).toEqual([
    { version: '0.20', tag: 'clarusjs@0.20.0' },
    { version: '0.19', tag: 'clarusjs@0.19.1' },
  ])
  expect(toArchive(tags, s, [{ version: '0.19', tag: 'clarusjs@0.19.1' }])).toEqual([{ version: '0.20', tag: 'clarusjs@0.20.0' }])
  // A retired one stays retired
  expect(toArchive(tags, s, [{ version: '0.20', tag: 'clarusjs@0.20.0', retired: true }])).toEqual([{ version: '0.19', tag: 'clarusjs@0.19.1' }])
  // The default tag pattern (v1.2.3), and lines by major from 1.0
  expect(toArchive(['v1.0.0', 'v1.2.3', 'v2.0.0', 'v2.1.0'], settingsOf({}), [])).toEqual([{ version: '1', tag: 'v1.2.3' }])
  expect(lineOf('0.19.1')).toBe('0.19')
  expect(lineOf('2.3.4')).toBe('2')
})

test('where an archive downloads from: the download pattern, or the GitHub release of the repository', () => {
  const entry = { version: '0.19', tag: 'clarusjs@0.19.1' }
  expect(downloadUrl(settingsOf({}, 'https://github.com/forinda/clarusjs.git'), entry)).toBe(
    'https://github.com/forinda/clarusjs/releases/download/clarusjs%400.19.1/docs-v0.19.tar.gz',
  )
  expect(downloadUrl(settingsOf({ download: 'https://cdn.example/{tag}/{asset}' }), entry)).toBe('https://cdn.example/clarusjs%400.19.1/docs-v0.19.tar.gz')
  expect(() => downloadUrl(settingsOf({}), entry)).toThrow(/download/)
  // A repository name with dots
  expect(downloadUrl(settingsOf({}, 'git+https://github.com/acme/my.docs.git'), entry)).toMatch(/^https:\/\/github\.com\/acme\/my\.docs\/releases\//)
  expect(downloadUrl(settingsOf({}, 'github:acme/my.docs'), entry)).toMatch(/^https:\/\/github\.com\/acme\/my\.docs\/releases\//)
})

// The guards run against a stand-in for the Navigation API: each must stop the site's own navigator (registered after
// it) from taking over a navigation that crosses versions, so the browser loads that page.
const navigateWith = (script: string, from = '/guide/x') => (url: string) => {
  const navigation = new EventTarget()
  let takenOver = false
  new Function('navigation', 'window', 'location', script)(navigation, { navigation }, { pathname: from })
  navigation.addEventListener('navigate', () => { takenOver = true })
  navigation.dispatchEvent(Object.assign(new Event('navigate'), { destination: { url: new URL(url, 'https://x.dev').href } }))
  return takenOver
}

test('an archived page: navigations leaving its version load the page; its guard is first in <head>', () => {
  const script = /<head><script>([\s\S]*?)<\/script>/.exec(markSnapshot(page(''), opts))?.[1]
  expect(script).toBe(archivedGuard('/v0.19/'))
  const takesOver = navigateWith(script!)
  expect(takesOver('/v0.19/guide/forms')).toBe(true)
  expect(takesOver('/guide/forms')).toBe(false)
  expect(takesOver('/v0.20/guide/forms')).toBe(false)
})

test('the latest docs: navigations into an archived version load the page, under any base', () => {
  const takesOver = navigateWith(LATEST_GUARD)
  expect(takesOver('/guide/forms')).toBe(true)
  expect(takesOver('/v0.19/guide/forms')).toBe(false)
  expect(takesOver('/v0.19')).toBe(false) // without the slash too
  expect(takesOver('/docs/v1/')).toBe(false)
  expect(takesOver('/versions')).toBe(true)
})

test('the theme\'s guard in an archive built with it: within its version swaps, out of it loads', () => {
  const takesOver = navigateWith(LATEST_GUARD, '/v0.20/guide/x')
  expect(takesOver('/v0.20/guide/forms')).toBe(true)
  expect(takesOver('/v0.20')).toBe(true)
  expect(takesOver('/guide/forms')).toBe(false)
  expect(takesOver('/v0.19/guide/forms')).toBe(false)
})

test('themeDocs({ versions }): the menu\'s data as a virtual module, and the archived paths kept out of the link check', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { themeDocs } = await import('../src/vite.js')
  const root = mkdtempSync(join(tmpdir(), 'theme-versions-'))
  writeFileSync(join(root, 'versions.json'), JSON.stringify({ versions: [{ version: '0.19', tag: 'v0.19.1' }, { version: '0.18', tag: 'v0.18.0', retired: true }] }))
  const plugin = themeDocs({ versions: { current: 'v0.20.0', links: [{ label: 'Release notes', href: '/releases' }], menu: 5, all: '/versions' } }) as any
  plugin.configResolved({ root, base: '/docs/' })
  const id = plugin.resolveId('virtual:theme-docs/versions')
  const data = JSON.parse(/export default (.*)\n/.exec(plugin.load(id))![1]!)
  expect(data).toEqual({
    current: 'v0.20.0',
    archived: [{ version: '0.19', tag: 'v0.19.1' }],
    links: [{ label: 'Release notes', href: '/releases' }],
    menu: 5,
    all: '/versions',
  })
  // Retired ones too: links to them redirect, so they aren't missing pages either
  expect(plugin.api.clarusLinksIgnore()).toEqual(['/v0.19/', '/v0.18/'])
  // Without the option: nothing, and no versions.json needed
  const off = themeDocs() as any
  off.configResolved({ root: mkdtempSync(join(tmpdir(), 'theme-noversions-')), base: '/' })
  expect(off.api.clarusLinksIgnore()).toEqual([])
}, 30_000) // its first import loads clarusjs/vite (and Vite): near 5 s on CI while every package's tests run

test('the theme\'s page head carries the same guard as LATEST_GUARD', async () => {
  const { readFileSync } = await import('node:fs')
  const head = readFileSync(new URL('../src/page-head.tscl', import.meta.url), 'utf8')
  expect(head).toContain(LATEST_GUARD)
})

test('fetch: unpacks each archive, with _redirects for each version\'s 404 and retired ones; on Vercel, routes and clean URLs in config.json', async () => {
  const { execFileSync } = await import('node:child_process')
  const { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join, resolve } = await import('node:path')
  const cli = resolve(import.meta.dirname, '../src/versions-cli.js')
  const make = () => {
    const site = mkdtempSync(join(tmpdir(), 'versions-fetch-'))
    const arch = join(site, 'arch')
    mkdirSync(join(arch, 'guide/lists'), { recursive: true })
    writeFileSync(join(arch, 'guide/lists/index.html'), 'lists 0.19')
    writeFileSync(join(arch, 'index.html'), 'home 0.19')
    // An archived page removed since: its banner's link to the latest docs (#1750)
    mkdirSync(join(arch, 'guide/old'), { recursive: true })
    writeFileSync(join(arch, 'guide/old/index.html'), '<body><div class="old-version-banner" role="note">0.19. <a href="/guide/old" target="_self">Same page in the latest docs</a></div></body>')
    // A folder of the live site that is no page (guide/ has no index.html there): no page to link to either
    mkdirSync(join(arch, 'guide'), { recursive: true })
    writeFileSync(join(arch, 'guide/index.html'), '<body><div class="old-version-banner" role="note">0.19. <a href="/guide" target="_self">Same page in the latest docs</a></div></body>')
    // Its version menu, built under /v0.19/: links to other versions came out under that base (/v0.19/v0.18/…)
    mkdirSync(join(arch, 'guide/menu'), { recursive: true })
    writeFileSync(join(arch, 'guide/menu/index.html'), '<details class="td-version-menu"><a href="/v0.19/guide/menu">v0.19</a><a href="/v0.19/v0.18/guide/menu">v0.18</a></details>')
    // A live page newer than 0.19: its version menu links to the same path there, which 0.19 doesn't have
    mkdirSync(join(site, 'dist/client/guide/security'), { recursive: true })
    writeFileSync(join(site, 'dist/client/guide/security/index.html'), '<a href="/v0.19/guide/security">v0.19</a><a href="/v0.19/guide/lists">l</a><a href="/v0.19/guide">g</a>')
    mkdirSync(join(site, 'archives'))
    execFileSync('tar', ['-czf', join(site, 'archives/docs-v0.19.tar.gz'), '-C', arch, '.'])
    writeFileSync(join(site, 'versions.json'), JSON.stringify({ versions: [{ version: '0.19', tag: 'v0.19.1' }, { version: '0.18', tag: 'v0.18.0', retired: true }] }))
    return site
  }
  // A static host (Netlify, Cloudflare Pages): the files, and _redirects
  const site = make()
  mkdirSync(join(site, 'dist/client'), { recursive: true })
  execFileSync(process.execPath, [cli, 'fetch', '--from', 'archives'], { cwd: site, stdio: 'ignore' })
  expect(readFileSync(join(site, 'dist/client/v0.19/guide/lists/index.html'), 'utf8')).toBe('lists 0.19')
  expect(readFileSync(join(site, 'dist/client/_redirects'), 'utf8')).toBe('/v0.18/* /:splat 301\n/v0.19/* /v0.19/404.html 404\n')
  expect(readFileSync(join(site, 'dist/client/guide/security/index.html'), 'utf8')).toBe('<a href="/v0.19/">v0.19</a><a href="/v0.19/guide/lists">l</a><a href="/v0.19/guide">g</a>') // 0.19 has /guide
  expect(readFileSync(join(site, 'dist/client/v0.19/guide/old/index.html'), 'utf8')).toContain('<a href="/" target="_self">')
  expect(readFileSync(join(site, 'dist/client/v0.19/guide/menu/index.html'), 'utf8')).toBe('<details class="td-version-menu"><a href="/v0.19/guide/menu">v0.19</a><a href="/v0.18/guide/menu">v0.18</a></details>')
  expect(readFileSync(join(site, 'dist/client/v0.19/guide/index.html'), 'utf8')).toContain('<a href="/" target="_self">')
  // Vercel (adapter: 'vercel'): into .vercel/output/static, with routes and overrides in its config.json
  const vsite = make()
  mkdirSync(join(vsite, '.vercel/output/static'), { recursive: true })
  const routes = [{ src: '^/(.+)/$', dest: '/$1', continue: true }, { handle: 'filesystem' }, { handle: 'error' }, { src: '.*', status: 404, dest: '/404.html' }]
  writeFileSync(join(vsite, '.vercel/output/config.json'), JSON.stringify({ version: 3, routes, overrides: {} }))
  execFileSync(process.execPath, [cli, 'fetch', '--from', 'archives'], { cwd: vsite, stdio: 'ignore' })
  expect(existsSync(join(vsite, '.vercel/output/static/v0.19/guide/lists/index.html'))).toBe(true)
  const config = JSON.parse(readFileSync(join(vsite, '.vercel/output/config.json'), 'utf8'))
  expect(config.overrides['v0.19/guide/lists/index.html']).toEqual({ path: 'v0.19/guide/lists' })
  expect(config.overrides['v0.19/index.html']).toEqual({ path: 'v0.19' })
  expect(config.routes[0]).toEqual({ src: '^/v0\\.18(?:/(.*))?$', status: 301, headers: { Location: '/$1' } })
  const error = config.routes.findIndex((r: any) => r.handle === 'error')
  expect(config.routes[error + 1]).toEqual({ src: '^/v0\\.19/.*', status: 404, dest: '/v0.19/404.html' })
  expect(config.routes.at(-1)).toEqual({ src: '.*', status: 404, dest: '/404.html' })
})

test('linkArchived: a link into an archived version keeps its page when that version has it, else goes to the version\'s home', () => {
  const pages = new Map([['0.30', new Set(['/', '/guide/lists'])]])
  const html = '<a href="/v0.30/guide/lists">v0.30</a><a href="/v0.30/guide/security">v0.30</a><a href="/v0.30/guide/security#x">x</a>' +
    '<a href="/v0.30/">home</a><a href="/v0.29/guide/security">other</a><a href="/guide/security">live</a>'
  expect(linkArchived(html, '/', pages)).toBe('<a href="/v0.30/guide/lists">v0.30</a><a href="/v0.30/">v0.30</a><a href="/v0.30/">x</a>' +
    '<a href="/v0.30/">home</a><a href="/v0.29/guide/security">other</a><a href="/guide/security">live</a>')
  // Under a base
  expect(linkArchived('<a href="/docs/v0.30/guide/security">', '/docs/', pages)).toBe('<a href="/docs/v0.30/">')
  expect(linkArchived('<a href="/docs/v0.30/guide/lists">', '/docs/', pages)).toBe('<a href="/docs/v0.30/guide/lists">')
})

test('linkArchived: a percent-encoded link matches the archive page it names (a space in a folder name)', () => {
  const pages = new Map([['0.30', new Set(['/', '/guide/a b'])]])
  expect(linkArchived('<a href="/v0.30/guide/a%20b">x</a><a href="/v0.30/guide/a%20c">y</a>', '/', pages)).toBe('<a href="/v0.30/guide/a%20b">x</a><a href="/v0.30/">y</a>')
})

test('linkArchived: an explicit link to a file the archive has (an index.html, an asset, a .txt) is kept', () => {
  const pages = new Map([['0.30', archivePaths(['index.html', 'guide/lists/index.html', 'assets/app.css', 'llms.txt', '404.html'])]])
  const kept = '<a href="/v0.30/guide/lists/index.html"><a href="/v0.30/assets/app.css"><a href="/v0.30/llms.txt"><a href="/v0.30/guide/lists/">'
  expect(linkArchived(kept, '/', pages)).toBe(kept)
  expect(linkArchived('<a href="/v0.30/guide/security/index.html"><a href="/v0.30/missing.json">', '/', pages)).toBe(
    '<a href="/v0.30/"><a href="/v0.30/">',
  )
})

test('lines: "major" with `minors` keeps the newest major\'s latest minors too; "minor" every minor; auto by minor before 1.0', () => {
  const tags = ['v1.0.0', 'v1.4.2', 'v2.0.0', 'v2.1.0', 'v2.2.3', 'v2.3.0']
  expect(toArchive(tags, settingsOf({ minors: 2 }), [])).toEqual([
    { version: '2.2', tag: 'v2.2.3' },
    { version: '2.1', tag: 'v2.1.0' },
    { version: '1', tag: 'v1.4.2' },
  ])
  expect(toArchive(tags, settingsOf({ lines: 'minor' }), []).map((a) => a.version)).toEqual(['2.2', '2.1', '2.0', '1.4', '1.0'])
  expect(toArchive(tags, settingsOf({ lines: 'major' }), [])).toEqual([{ version: '1', tag: 'v1.4.2' }])
  expect(lineOf('2.3.1', settingsOf({ minors: 1 }), 2)).toBe('2.3')
  expect(lineOf('1.3.1', settingsOf({ minors: 1 }), 2)).toBe('1')
  expect(lineOf('0.4.1', settingsOf({ lines: 'major' }), 2)).toBe('0')
})

test('plan: what is served and what redirects, from versions.json alone (latest, keep, minors, retired)', () => {
  const list = [
    { version: '2.3', tag: 'v2.3.0' },
    { version: '2.2', tag: 'v2.2.3' },
    { version: '2.1', tag: 'v2.1.0' },
    { version: '1', tag: 'v1.4.2' },
    { version: '0.9', tag: 'v0.9.0', retired: true },
  ]
  // 2.4 is live, minors: 2 → 2.3 and 2.2 served, 2.1 past the limit
  expect(plan({ latest: '2.4.0', minors: 2, versions: list })).toEqual({
    served: ['2.3', '2.2', '1'],
    retired: [{ version: '2.1', to: '' }, { version: '0.9', to: '' }],
  })
  // keep: 2 → only the newest two served
  expect(plan({ latest: '2.4.0', minors: 2, keep: 2, versions: list }).served).toEqual(['2.3', '2.2'])
  // 3.0 is live and 2 archived: 2.x minors redirect to /v2/, not to the latest docs
  const after = [{ version: '2', tag: 'v2.4.1' }, ...list]
  expect(plan({ latest: '3.0.0', minors: 2, versions: after })).toEqual({
    served: ['2', '1'],
    retired: [
      { version: '2.3', to: '2' },
      { version: '2.2', to: '2' },
      { version: '2.1', to: '2' },
      { version: '0.9', to: '' },
    ],
  })
  // Without latest (not archived yet): everything listed and not retired is served
  expect(plan({ versions: list }).served).toEqual(['2.3', '2.2', '2.1', '1'])
})

test('themeDocs() pre-bundles mermaid in dev when the site has it, so a first diagram never waits on a reload', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { themeDocs } = await import('../src/vite.js')
  const withIt = mkdtempSync(join(tmpdir(), 'theme-mermaid-'))
  writeFileSync(join(withIt, 'package.json'), '{}')
  mkdirSync(join(withIt, 'node_modules/mermaid'), { recursive: true })
  writeFileSync(join(withIt, 'node_modules/mermaid/package.json'), JSON.stringify({ name: 'mermaid', main: 'index.js' }))
  writeFileSync(join(withIt, 'node_modules/mermaid/index.js'), '')
  expect((themeDocs() as any).config({ root: withIt })).toEqual({ optimizeDeps: { include: ['mermaid'] } })
  // Without it: from the filesystem's root nothing is found (test temp folders sit inside this repository, which has it)
  expect((themeDocs() as any).config({ root: '/' })).toBeUndefined()
})

test('the command reports a failure on one line and exits 1 (thrown, so a snapshot removes its worktree first)', async () => {
  const { spawnSync } = await import('node:child_process')
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join, resolve } = await import('node:path')
  const site = mkdtempSync(join(tmpdir(), 'versions-fail-'))
  writeFileSync(join(site, 'versions.json'), JSON.stringify({ versions: [] }))
  const run = spawnSync(process.execPath, [resolve(import.meta.dirname, '../src/versions-cli.js'), 'fetch'], { cwd: site, encoding: 'utf8' })
  expect(run.status).toBe(1)
  expect(run.stderr.trim()).toMatch(/^clarusjs-docs-versions: .*doesn't exist: build the site first$/)
})

test('snapshot: every {base} in the build command is replaced, and an entry\'s own build and out win over the global ones', async () => {
  const { execFileSync } = await import('node:child_process')
  const { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join, resolve } = await import('node:path')
  const cli = resolve(import.meta.dirname, '../src/versions-cli.js')
  const site = mkdtempSync(join(tmpdir(), 'versions-snapshot-'))
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgSign=false', '-c', 'tag.gpgSign=false', ...a], { cwd: site, stdio: 'ignore' })
  git('init', '-q')
  writeFileSync(join(site, 'README'), '')
  git('add', '.')
  git('commit', '-qm', 'x')
  for (const t of ['v0.1.0', 'v0.2.0', 'v0.3.0']) git('tag', t)
  const page = (dir: string) => `mkdir -p ${dir} && printf '<html><head></head><body><a href="{base}a">{base}</a></body></html>' > ${dir}/index.html`
  // 0.1 was built by another tool (its own command and output folder); 0.2 by the global command
  const old = { version: '0.1', tag: 'v0.1.0', build: page('old/out'), out: 'old/out' }
  writeFileSync(join(site, 'versions.json'), JSON.stringify({ install: 'true', build: page('dist/client'), versions: [old] }))
  // --upload calls gh: a stand-in that does nothing
  const bin = join(site, '.bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\n')
  chmodSync(join(bin, 'gh'), 0o755)
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` }
  execFileSync(process.execPath, [cli, 'snapshot', 'v0.1.0', '--upload'], { cwd: site, stdio: 'ignore', env })
  execFileSync(process.execPath, [cli, 'snapshot', 'v0.2.0'], { cwd: site, stdio: 'ignore', env })
  const unpack = (v: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'versions-unpack-'))
    execFileSync('tar', ['-xzf', join(site, '.versions', `docs-v${v}.tar.gz`), '-C', dir])
    return readFileSync(join(dir, 'index.html'), 'utf8')
  }
  expect(unpack('0.1')).toContain('<a href="/v0.1/a">/v0.1/</a>')
  expect(unpack('0.2')).toContain('<a href="/v0.2/a">/v0.2/</a>')
  // Listing it after the upload keeps its own build and out
  expect(JSON.parse(readFileSync(join(site, 'versions.json'), 'utf8')).versions[0]).toEqual(old)
})

test('a robots meta with content before name is replaced too (#1512)', () => {
  const out = markSnapshot(page('<meta content="index,follow" name="robots">'), opts)
  expect(out).not.toContain('index,follow')
  expect(out.match(/name="robots"/g)).toHaveLength(1)
})

test('linkLatest (#1750): the banner links to the same page in the latest docs when they have it, else to their home', () => {
  const live = archivePaths(['index.html', 'guide/lists/index.html'])
  const kept = markSnapshot(page(''), opts)
  expect(linkLatest(kept, '/', live)).toBe(kept)
  const gone = markSnapshot(page(''), { ...opts, path: '/guide/removed' })
  expect(linkLatest(gone, '/', live)).toContain('<a href="/" target="_self">Same page in the latest docs</a>')
  // under a base, and only the banner's link: the page's own links into its version stay
  const based = markSnapshot(page('', '<a href="/docs/v0.19/guide/removed">x</a>'), { ...opts, base: '/docs/', path: '/guide/removed' })
  const out = linkLatest(based, '/docs/', live)
  expect(out).toContain('<a href="/docs/" target="_self">Same page in the latest docs</a>')
  expect(out).toContain('<a href="/docs/v0.19/guide/removed">x</a>')
})

test('linkSiblings: an archived page\'s version menu links to the other versions out of its base (/v0.37/v0.35/x was a 404)', () => {
  const known = new Set(['0.37', '0.35', '0.3', '2', '1.1', '1.2', '1'])
  // Both menus an archive has: the header's popover (a <span> holding a <span>) and the drawer's <details>, old class or td-
  const popover = '<span popover id="version-menu" style="x"><a href="/v0.37/guide/start" aria-current="true">v0.37.0 (<span>latest</span>)</a><a href="/v0.37/v0.35/guide/start">v0.35</a><a href="/v0.37/v0.3/">v0.3</a><a href="/v0.37/versions">All</a></span>'
  const details = (cls: string) => `<details class="${cls} group"><summary>v0.37.0</summary><ul><li><a href="/v0.37/v0.35/guide/start">v0.35</a></li><li><a href="/v0.37/v0.35x">x</a></li></ul></details>`
  expect(linkSiblings(popover, '/', '0.37', known)).toBe('<span popover id="version-menu" style="x"><a href="/v0.37/guide/start" aria-current="true">v0.37.0 (<span>latest</span>)</a><a href="/v0.35/guide/start">v0.35</a><a href="/v0.3/">v0.3</a><a href="/v0.37/versions">All</a></span>')
  // #2029: the header's popover is id="td_version-menu" from 0.20.1; archives built before it keep id="version-menu"
  // #2029 review: by its id attribute, not a data-id that ends the same
  expect(linkSiblings('<span data-id="td_version-menu"><a href="/v0.37/v0.35/guide">x</a></span>', '/', '0.37', known)).toBe('<span data-id="td_version-menu"><a href="/v0.37/v0.35/guide">x</a></span>')
  expect(linkSiblings('<details data-class="version-menu"><a href="/v0.37/v0.35/guide">x</a></details>', '/', '0.37', known)).toBe('<details data-class="version-menu"><a href="/v0.37/v0.35/guide">x</a></details>')
  expect(linkSiblings(popover.replace('id="version-menu"', 'id="td_version-menu"'), '/', '0.37', known)).toContain('<a href="/v0.35/guide/start">v0.35</a>')
  for (const cls of ['version-menu', 'td-version-menu'])
    expect(linkSiblings(details(cls), '/', '0.37', known)).toBe(`<details class="${cls} group"><summary>v0.37.0</summary><ul><li><a href="/v0.35/guide/start">v0.35</a></li><li><a href="/v0.37/v0.35x">x</a></li></ul></details>`)
  expect(linkSiblings('<details class="td-version-menu"><a href="/docs/v1.2/v1.1/a"></details>', '/docs/', '1.2', known)).toBe('<details class="td-version-menu"><a href="/docs/v1.1/a"></details>')
  // #1804 review: outside the menus a link is the archive's own, even to a folder named like a listed version (v2/):
  // after a popover's nested </span> too
  const content = '<p><a href="/v0.37/v2/migrating">Migrating</a> <a href="/v0.37/v0.35/notes">notes</a></p>'
  expect(linkSiblings(content, '/', '0.37', known)).toBe(content)
  expect(linkSiblings(popover + content, '/', '0.37', known)).toBe(linkSiblings(popover, '/', '0.37', known) + content)
  // The "All versions" page's table is one too; its own row is no longer "latest"
  const table = '<table class="version-list x"><tr><td><a href="/v0.37/">v0.37.0</a> (<span>latest</span>)</td></tr><tr><td><a href="/v0.37/v0.35/">v0.35</a></td></tr></table>'
  expect(linkSiblings(table, '/', '0.37', known)).toBe('<table class="version-list x"><tr><td><a href="/v0.37/">v0.37.0</a></td></tr><tr><td><a href="/v0.35/">v0.35</a></td></tr></table>')
  // and inside one, only listed versions
  expect(linkSiblings('<details class="td-version-menu"><a href="/v0.37/v9/x"></details>', '/', '0.37', known)).toBe('<details class="td-version-menu"><a href="/v0.37/v9/x"></details>')
})

test('markMenu: an archived menu\'s own version is no longer "latest"; a latest entry before it goes to the banner\'s page', () => {
  const banner = '<div class="old-version-banner" role="note">0.37. <a href="/guide/start" target="_self">Same page in the latest docs</a></div>'
  const cls = 'block px-2 py-1.5 font-semibold text-accent no-underline'
  const html = banner + `<span popover><a href="/v0.37/guide/start" aria-current="true">v0.37.0 (<span lang="en">latest</span>)</a><a href="/v0.35/guide/start">v0.35</a></span>` +
    `<ul><li><a href="/v0.37/guide/start" aria-current="true" class="${cls}">v0.37.0 (latest)</a></li></ul>`
  expect(markMenu(html, '/', '0.37')).toBe(banner + '<span popover><a href="/guide/start"><span lang="en">latest</span></a><a href="/v0.37/guide/start" aria-current="true">v0.37.0</a><a href="/v0.35/guide/start">v0.35</a></span>' +
    `<ul><li><a href="/guide/start" class="block px-2 py-1.5 text-fg no-underline">latest</a></li><li><a href="/v0.37/guide/start" aria-current="true" class="${cls}">v0.37.0</a></li></ul>`)
  // A section link is current too (aria-current="true"), and may end in parentheses: not a version, left alone
  const section = '<a href="/v0.37/api/" aria-current="true">API (beta)</a>'
  expect(markMenu(section, '/', '0.37')).toBe(section)
  // No banner (a fragment): the latest docs' home; marking twice changes nothing
  expect(markMenu('<a href="/docs/v1.2/" aria-current="true">v1.2.0 (latest)</a>', '/docs/', '1.2')).toBe('<a href="/docs/">latest</a><a href="/docs/v1.2/" aria-current="true">v1.2.0</a>')
  expect(markMenu(markMenu(html, '/', '0.37'), '/', '0.37')).toBe(markMenu(html, '/', '0.37'))
})

test('#1804 review: linkArchived matches a percent-encoded file name to its file (C%2B%2B.pdf is C++.pdf)', () => {
  const pages = new Map([['0.30', archivePaths(['downloads/C++.pdf', 'guide/a b/index.html'])]])
  const kept = '<a href="/v0.30/downloads/C%2B%2B.pdf"><a href="/v0.30/guide/a%20b">'
  expect(linkArchived(kept, '/', pages)).toBe(kept)
})

test('#1804 review: on an archived page, linkArchived leaves its links into its own version as they were', () => {
  const pages = new Map([['0.30', archivePaths(['guide/a/index.html'])]])
  const own = '<a href="/v0.30/guide/not-listed">'
  expect(linkArchived(own, '/', pages, '0.30')).toBe(own)
  expect(linkArchived(own, '/', pages)).toBe('<a href="/v0.30/">')
})

test('#915·5: markNewer: an archived menu lists the versions archived after it, between the latest docs and its own', () => {
  const cls = 'block px-2 py-1.5 font-semibold text-accent no-underline'
  const html = '<span id="version-menu" popover><a href="/guide/start"><span lang="en">latest</span></a><a href="/v0.23/guide/start" aria-current="true">v0.23.1</a><a href="/v0.22/guide/start">v0.22</a></span>' +
    `<details class="td-version-menu"><ul><li><a href="/guide/start" class="block px-2 py-1.5 text-fg no-underline">latest</a></li><li><a href="/v0.23/guide/start" aria-current="true" class="${cls}">v0.23.1</a></li><li><a href="/v0.22/guide/start" class="x">v0.22</a></li></ul></details>`
  const out = markNewer(html, '/', '0.23', ['0.25', '0.24'])
  expect(out).toBe('<span id="version-menu" popover><a href="/guide/start"><span lang="en">latest</span></a><a href="/v0.25/guide/start">v0.25</a><a href="/v0.24/guide/start">v0.24</a><a href="/v0.23/guide/start" aria-current="true">v0.23.1</a><a href="/v0.22/guide/start">v0.22</a></span>' +
    `<details class="td-version-menu"><ul><li><a href="/guide/start" class="block px-2 py-1.5 text-fg no-underline">latest</a></li><li><a href="/v0.25/guide/start" class="block px-2 py-1.5 text-fg no-underline">v0.25</a></li><li><a href="/v0.24/guide/start" class="block px-2 py-1.5 text-fg no-underline">v0.24</a></li><li><a href="/v0.23/guide/start" aria-current="true" class="${cls}">v0.23.1</a></li><li><a href="/v0.22/guide/start" class="x">v0.22</a></li></ul></details>`)
  // Again (each deploy unpacks and marks): nothing added twice; under a base, the base kept
  expect(markNewer(out, '/', '0.23', ['0.25', '0.24'])).toBe(out)
  expect(markNewer('<span id="version-menu"><a href="/docs/v1.2/" aria-current="true">v1.2.0</a></span>', '/docs/', '1.2', ['1.3'])).toBe('<span id="version-menu"><a href="/docs/v1.3/">v1.3</a><a href="/docs/v1.2/" aria-current="true">v1.2.0</a></span>')
  // Outside a version menu, a current link is left alone
  expect(markNewer('<nav><a href="/v0.23/guide/start" aria-current="true">Start</a></nav>', '/', '0.23', ['0.24'])).toBe('<nav><a href="/v0.23/guide/start" aria-current="true">Start</a></nav>')
})

test('#915·5: fetch: an archived menu lists the versions archived after it; a page the newer one lacks goes to its home', async () => {
  const { execFileSync } = await import('node:child_process')
  const { mkdirSync, mkdtempSync, readFileSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join, resolve } = await import('node:path')
  const site = mkdtempSync(join(tmpdir(), 'versions-newer-'))
  const pack = (version: string, files: Record<string, string>) => {
    const arch = join(site, `arch-${version}`)
    for (const [file, html] of Object.entries(files)) {
      mkdirSync(join(arch, file, '..'), { recursive: true })
      writeFileSync(join(arch, file), html)
    }
    execFileSync('tar', ['-czf', join(site, `archives/docs-v${version}.tar.gz`), '-C', arch, '.'])
  }
  mkdirSync(join(site, 'archives'))
  mkdirSync(join(site, 'dist/client'), { recursive: true })
  // As built when each was the latest: its own entry current, older ones after it
  const menu = (own: string, path: string, older: string[]) => `<span id="version-menu" popover><a href="/v${own}${path}" aria-current="true">v${own}.0 (<span>latest</span>)</a>${older.map((v) => `<a href="/v${own}/v${v}${path}">v${v}</a>`).join('')}</span>`
  pack('0.20', { 'index.html': menu('0.20', '/', ['0.19']), 'guide/a/index.html': menu('0.20', '/guide/a', ['0.19']) })
  pack('0.19', { 'index.html': menu('0.19', '/', []), 'guide/a/index.html': menu('0.19', '/guide/a', []), 'guide/gone/index.html': menu('0.19', '/guide/gone', []) })
  writeFileSync(join(site, 'versions.json'), JSON.stringify({ versions: [{ version: '0.20', tag: 'v0.20.0' }, { version: '0.19', tag: 'v0.19.0' }] }))
  execFileSync(process.execPath, [resolve(import.meta.dirname, '../src/versions-cli.js'), 'fetch', '--from', 'archives'], { cwd: site, stdio: 'ignore' })
  const read = (file: string) => readFileSync(join(site, 'dist/client', file), 'utf8')
  expect(read('v0.19/guide/a/index.html')).toBe('<span id="version-menu" popover><a href="/"><span>latest</span></a><a href="/v0.20/guide/a">v0.20</a><a href="/v0.19/guide/a" aria-current="true">v0.19.0</a></span>')
  expect(read('v0.19/guide/gone/index.html')).toContain('<a href="/v0.20/">v0.20</a>') // 0.20 has no /guide/gone
  // The newest archive has none newer: as before
  expect(read('v0.20/guide/a/index.html')).toBe('<span id="version-menu" popover><a href="/"><span>latest</span></a><a href="/v0.20/guide/a" aria-current="true">v0.20.0</a><a href="/v0.19/guide/a">v0.19</a></span>')
})

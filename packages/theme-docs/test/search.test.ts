// Search: sections from built pages, a sharded index (never one big file), and queries that load only what they need.
import { expect, test } from 'vitest'
import { resolve } from 'node:path'
import { buildIndex, sectionsOf, pageFiles } from '../src/vite.js'
import { search, tokens, marks, excerpt, grouped } from '../src/search.js'

const page = (main: string, head = '') => `<!doctype html><html><head><title>T</title>${head}</head><body><nav class="td-sidebar">Sidebar words</nav><main class="td-content" id="td_content" tabindex="-1">${main}</main></body></html>`

const html = page(`<p class="td-crumb">Guide › Templates</p>
<details class="td-toc-inline"><summary>On this page</summary><ul><li><a href="#one">One</a></li></ul></details>
<h1 id="holes" tabindex="-1">Holes &amp; more</h1><p class="td-lead"><code>&#123;&#123; }}</code> holes print values.</p>
<script>ignored()</script><style>.x{}</style>
<h2 id="one" tabindex="-1">First <em>part</em> <a class="header-anchor" href="#one" aria-label="Permalink">#</a></h2><p>Escaped &lt;b&gt; text<!--[0-->.<!--]--></p>
<h3 id="two">Second</h3><p>Café rows</p><h2>No id</h2><p>still second</p>
<footer class="td-page-footer"><a class="td-edit" href="#">Edit this page</a></footer>`)

test('a page splits at its h2/h3 (with ids) into sections; theme chrome, scripts and markup are left out', () => {
  expect(sectionsOf(html, '/guide/holes')).toEqual([
    { u: '/guide/holes', p: 'Holes & more', h: 'Holes & more', t: '{{ }} holes print values.' },
    { u: '/guide/holes#one', p: 'Holes & more', h: 'First part', t: 'Escaped <b> text.' },
    { u: '/guide/holes#two', p: 'Holes & more', h: 'Second', t: 'Café rows No id still second' },
  ])
})

test('pages without content, noindex pages and data-search="false" pages are not indexed', () => {
  expect(sectionsOf('<html><body><div id="app"></div></body></html>', '/tour/1')).toEqual([])
  expect(sectionsOf(page('<h1>X</h1>', '<meta name="robots" content="noindex">'), '/x')).toEqual([])
  expect(sectionsOf(page('<h1 data-search="false">X</h1>'), '/x')).toEqual([])
})

test('tokens: lowercase words, accents folded, one-letter words dropped', () => {
  expect(tokens('Café, <b>Ñame</b> a x2 ISLANDS')).toEqual(['cafe', 'name', 'x2', 'islands'])
})

test('the index is many small files: terms sharded by their first two letters, sections in chunks', () => {
  const sections = Array.from({ length: 70 }, (_, i) => ({ u: `/p${i}`, p: 'Page', h: 'Page', t: i === 3 ? 'signals and islands' : 'filler' }))
  const files = buildIndex(sections)
  expect([...files.keys()].sort()).toEqual(['s-0.json', 's-1.json', 't-fi.json', 't-is.json', 't-pa.json', 't-si.json']) // no t-an: "and" is a stop word (#914·13)
  expect(JSON.parse(files.get('s-1.json')!)).toHaveLength(6)
  expect(JSON.parse(files.get('t-is.json')!)).toEqual({ islands: [3, 1] }) // as written: a search for island meets it by its stem (#1872 review)
})

test('search: every word must match (the last as a prefix), headings rank first, only needed files load', async () => {
  const files = buildIndex([
    { u: '/a', p: 'State', h: 'State', t: 'Signals hold island state.' },
    { u: '/b', p: 'Islands', h: 'Islands', t: 'An island has state and signals.' },
    { u: '/c', p: 'Lists', h: 'Lists', t: 'Rows of items.' },
  ])
  const loaded: string[] = []
  const load = async (name: string) => { loaded.push(name); return JSON.parse(files.get(name)!) }
  const results = await search('island sta', load)
  expect(results.map((r) => r.u)).toEqual(['/a', '/b'])
  expect(results[0]).toEqual({ u: '/a', p: 'State', h: 'State', t: 'Signals hold island state.' })
  expect(loaded.sort()).toEqual(['s-0.json', 't-is.json', 't-st.json'])
  expect(await search('island rows', load)).toEqual([])
  // A word repeated all over a long text doesn't outrank it in a heading: the text counts at most 3 times.
  const long = buildIndex([{ u: '/notes', p: 'Notes', h: 'Notes', t: 'island '.repeat(40) }, { u: '/i', p: 'Islands', h: 'Island', t: 'x' }])
  expect((await search('island', async (f) => JSON.parse(long.get(f)!))).map((r) => r.u)).toEqual(['/i', '/notes'])
  expect(await search('x', load)).toEqual([])
})

test('loads in Vite dev (the module runner), where the base comes from import.meta.env', async () => {
  const { createServer, isRunnableDevEnvironment } = await import('vite')
  const server = await createServer({ root: resolve(import.meta.dirname, '..'), configFile: false, logLevel: 'silent', base: '/docs/', server: { middlewareMode: true, ws: false } })
  try {
    const env = server.environments.ssr
    if (!isRunnableDevEnvironment(env)) throw new Error('no runner')
    const search = await env.runner.import<{ base: string }>('/src/search.js')
    expect(search.base).toBe('/docs/')
  } finally {
    await server.close()
  }
})

test("#360: the layout's parts carry a scope class; they stay out of the index all the same", () => {
  const html = page('<h1 id="start">Start</h1><details class="td-toc-inline cl-c-contents-1"><summary>On this page</summary><a href="#one">One</a></details><p>Body.</p><footer class="td-page-footer cl-c-page-footer-2"><a class="td-next" href="/x">Next page</a></footer>')
  expect(sectionsOf(html, '/start')).toEqual([{ u: '/start', p: 'Start', h: 'Start', t: 'Body.' }])
})

test('a class that only starts like one of them (crumb-note, custom-page-footer) stays in the index', () => {
  const html = page('<h1 id="start">Start</h1><p class="crumb-note">Keep me.</p><footer class="custom-page-footer">And me.</footer>')
  expect(sectionsOf(html, '/start')[0]!.t).toBe('Keep me. And me.')
})

test('review: words named like object properties (constructor, __proto__, toString) are indexed and found', async () => {
  const files = buildIndex([{ u: '/c', p: 'Classes', h: 'Classes', t: 'A constructor parameter property; __proto__ and toString.' }, { u: '/o', p: 'Other', h: 'Other', t: 'nothing here' }])
  const load = async (name: string) => JSON.parse(files.get(name)!)
  for (const word of ['constructor', '__proto__', 'tostring']) expect((await search(word, load)).map((r) => r.u)).toEqual(['/c'])
  expect(await search('valueof', load)).toEqual([]) // inherited, but not in any page
})

test('#914: sections follow non-Latin heading ids (one per heading, not section, section-1)', () => {
  const html = page('<h2 id="安装" tabindex="-1">安装 <a class="header-anchor" href="#安装">#</a></h2><p>Text.</p><h2 id="настройка" tabindex="-1">Настройка</h2><p>More.</p>')
  expect(sectionsOf(html, '/x').map((s) => s.u)).toEqual(['/x#安装', '/x#настройка'])
})

// #914·13: a smaller index and better matches. Common English words aren't indexed (a query skips them, except the last
// word, which may be the start of another: "the" → theme); plurals meet their singular; a word in the page's title ranks
// its sections above a page that only mentions it.
test('#914·13: stop words stay out of the index, plurals match, the page title counts', async () => {
  const files = buildIndex([
    { u: '/a', p: 'Notes', h: 'Notes', t: 'The island and the theme.' },
    { u: '/b', p: 'Islands', h: 'Overview', t: 'How an island works.' },
    { u: '/c', p: 'Stories', h: 'Stories', t: 'A story.' },
  ])
  const terms = Object.assign({}, ...[...files].filter(([f]) => f.startsWith('t-')).map(([, j]) => JSON.parse(j)))
  expect(Object.keys(terms)).not.toContain('the')
  expect(Object.keys(terms)).not.toContain('and')
  const load = async (f: string) => JSON.parse(files.get(f) ?? '{}')
  const urls = async (q: string) => (await search(q, load)).map((r) => r.u)
  expect(await urls('islands')).toEqual(['/b', '/a']) // plural to singular; the page titled Islands first
  expect(await urls('the island')).toEqual(['/b', '/a']) // "the" skipped
  expect(await urls('island the')).toEqual(['/a']) // last word: a prefix (theme)
  expect(await urls('story')).toEqual(['/c']) // stories → story
  // #1872 review: what's typed still finds a word it starts (storie → Stories), and a singular its plural as written
  // (cookie → Cookies, though "cookies" folds to "cooky")
  expect(await urls('storie')).toEqual(['/c'])
  const more = buildIndex([{ u: '/d', p: 'Cookies', h: 'Cookies', t: 'Set cookies.' }])
  expect((await search('cookie', async (f) => JSON.parse(more.get(f) ?? '{}'))).map((r) => r.u)).toEqual(['/d'])
  expect((await search('cookie set', async (f) => JSON.parse(more.get(f) ?? '{}'))).map((r) => r.u)).toEqual(['/d'])
})

test('#1984: marks splits a text into the words a query matches and the rest, accents and plurals folded', () => {
  expect(marks('Fragment navigation swaps the page', 'fragment navig')).toEqual([
    { t: 'Fragment', m: true }, { t: ' ', m: false }, { t: 'navigation', m: true }, { t: ' swaps the page', m: false },
  ])
  expect(marks('Islands and café', 'island cafe')).toEqual([{ t: 'Islands', m: true }, { t: ' and ', m: false }, { t: 'café', m: true }])
  expect(marks('No match here', 'zzz')).toEqual([{ t: 'No match here', m: false }])
  expect(marks('', 'x')).toEqual([])
  // A word only containing the query isn't marked: matches are words starting with it, as the search finds them
  expect(marks('reflow', 'flow')).toEqual([{ t: 'reflow', m: false }])
})

test('#1984: excerpt starts a long text shortly before its first match, at a word', () => {
  const text = 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen islands end'
  const out = excerpt(text, 'islands', 60)
  expect(out.startsWith('…')).toBe(true)
  expect(out).toContain('islands')
  expect(out.length).toBeLessThanOrEqual(62)
  expect(out.slice(1, 2)).not.toBe(' ')
  expect(excerpt('Short text', 'short', 60)).toBe('Short text') // short: as is
  expect(excerpt(text, 'zzz', 20)).toBe('One two three four…') // no match: the start
})

test('#1984: grouped keeps the ranking, each page once, where its best section ranks, numbered in the order shown', () => {
  const r = (p: string, h: string) => ({ u: `/${p}#${h}`, p, h, t: '' })
  expect(grouped([r('A', 'a1'), r('B', 'b1'), r('A', 'a2')])).toEqual([
    { key: '/A', page: 'A', items: [{ r: r('A', 'a1'), i: 0 }, { r: r('A', 'a2'), i: 1 }] },
    { key: '/B', page: 'B', items: [{ r: r('B', 'b1'), i: 2 }] },
  ])
})

test("#1984: a page written twice (<path>/index.html and its <path>.html copy) is indexed once; fragments and 404 never", () => {
  expect(pageFiles(['guide/a.html', 'guide/a/index.html', 'guide/a/index.frag.html', 'index.html', '404.html', 'solo.html', 'guide/b/index.html'], '')).toEqual([
    ['guide/a/index.html', '/guide/a'],
    ['guide/b/index.html', '/guide/b'],
    ['index.html', '/'],
    ['solo.html', '/solo'],
  ])
  expect(pageFiles(['index.html', 'x/index.html'], '/docs')).toEqual([['index.html', '/docs'], ['x/index.html', '/docs/x']])
})

test('#1987 review: marks() marks what search() matches: a word with an s less or more (cookie, cookies)', () => {
  expect(marks('Set a cookie', 'cookies').filter((s) => s.m).map((s) => s.t)).toEqual(['cookie'])
  expect(marks('Read cookies', 'cookie').filter((s) => s.m).map((s) => s.t)).toEqual(['cookies'])
})

test('#1987 review: an excerpt never starts after its first match', () => {
  const text = 'x'.repeat(45) + '.islands ' + 'tail '.repeat(35)
  expect(marks(excerpt(text, 'islands'), 'islands').some((s) => s.m)).toBe(true)
})

test('#1987 review: results group by page URL, not title: two pages titled Setup stay apart, in ranking order', () => {
  const r = (u: string, p: string) => ({ u, p, h: p, t: '' })
  const groups = grouped([r('/guide/setup#a', 'Setup'), r('/other#b', 'Other'), r('/tutorial/setup#c', 'Setup')] as never)
  expect(groups.map((g) => [g.key, g.page])).toEqual([['/guide/setup', 'Setup'], ['/other', 'Other'], ['/tutorial/setup', 'Setup']])
})

test('#1987 review: a primary index.html stays beside a page named index (/ and /index, /guide and /guide/index)', () => {
  expect(pageFiles(['index.html', 'index/index.html', 'index.html', 'guide/index.html', 'guide/index/index.html'].filter((f, i, a) => a.indexOf(f) === i), '')).toEqual([
    ['guide/index.html', '/guide'],
    ['guide/index/index.html', '/guide/index'],
    ['index.html', '/'],
    ['index/index.html', '/index'],
  ])
})

test('#1987 review: marks() splits words where tokens() does: combining accents kept in the word, other scripts apart', () => {
  expect(marks('My re\u0301sume\u0301 here', 'resume')).toEqual([{ t: 'My ', m: false }, { t: 're\u0301sume\u0301', m: true }, { t: ' here', m: false }])
  expect(marks('使用resource读取', 'resource')).toEqual([{ t: '使用', m: false }, { t: 'resource', m: true }, { t: '读取', m: false }])
})

test('#1987 review: an excerpt keeps a long matched word rather than cutting back to the space before it', () => {
  const text = 'prefix '.repeat(8) + 'islands'.repeat(25)
  expect(marks(excerpt(text, 'islands'), 'islands').some((s) => s.m)).toBe(true)
})

const fromFiles = (files: Map<string, string>) => async (name: string) => { const f = files.get(name); if (!f) throw new Error('404'); return JSON.parse(f) }

test('#2030 Latin letters that do not decompose (ł, ø, æ, ß, đ) stay in their words, and fold as é does', async () => {
  for (const word of ['Łódź', 'København', 'Straße', 'Ærø', 'Đakovo']) expect(tokens(word), word).toHaveLength(1)
  expect(tokens('Łódź Straße Ærø')).toEqual(['lodz', 'strasse', 'aero'])
  const files = buildIndex([{ u: '/pl', p: 'Łódź', h: 'Łódź', t: 'Miasto' }])
  expect((await search('lodz', fromFiles(files))).map((r) => r.u)).toEqual(['/pl'])
  expect(marks('w Łodzi', 'lodz')).toEqual([{ t: 'w ', m: false }, { t: 'Łodzi', m: true }])
})

test('#2030 a page in a non-Latin script is found by its own words (Cyrillic, Greek, Devanagari)', async () => {
  const files = buildIndex([
    { u: '/ru', p: 'Установка', h: 'Установка', t: 'Сигналы и острова' },
    { u: '/el', p: 'Εγκατάσταση', h: 'Εγκατάσταση', t: 'Σήματα' },
    { u: '/hi', p: 'स्थापना', h: 'स्थापना', t: 'संकेत' },
  ])
  const load = fromFiles(files)
  expect((await search('установка', load)).map((r) => r.u)).toEqual(['/ru'])
  expect((await search('сигн', load)).map((r) => r.u)).toEqual(['/ru']) // the last word as a prefix
  expect((await search('σήματα', load)).map((r) => r.u)).toEqual(['/el'])
  expect((await search('σηματα', load)).map((r) => r.u)).toEqual(['/el']) // accents folded, as in Latin
  expect((await search('संकेत', load)).map((r) => r.u)).toEqual(['/hi'])
  expect(marks('Сигналы и острова', 'сигналы')[0]).toEqual({ t: 'Сигналы', m: true })
  // Term files are named in ASCII, whatever the script (a URL or a file system may mangle other names)
  for (const name of files.keys()) expect(name, name).toMatch(/^[\w.-]+$/)
})

test('#2030 review: kana with voiced marks and ー stay in their word; found by the whole word and its start, and marked', async () => {
  expect(tokens('ページ')).toHaveLength(1)
  expect(tokens('がっこう')).toHaveLength(1)
  expect(tokens('使用ページ、がっこう。')).toHaveLength(2) // punctuation still ends a word
  const files = buildIndex([{ u: '/jp', p: 'ページ', h: 'ページ', t: 'がっこうへ行く' }, { u: '/hi', p: 'こんにちは', h: 'こんにちは', t: '' }])
  const load = fromFiles(files)
  expect((await search('ページ', load)).map((r) => r.u)).toEqual(['/jp'])
  expect((await search('ペー', load)).map((r) => r.u)).toEqual(['/jp'])
  expect((await search('がっこう', load)).map((r) => r.u)).toEqual(['/jp'])
  expect(marks('がっこう', 'がっこう')).toEqual([{ t: 'がっこう', m: true }])
})

test('#2031 an -es plural meets its singular (classes / class, boxes / box, matches / match, wishes / wish)', async () => {
  const files = buildIndex([
    { u: '/class', p: 'Binding', h: 'Binding', t: 'Bind a class to an element.' },
    { u: '/box', p: 'Layout', h: 'Layout', t: 'Each box is a flex item.' },
    { u: '/match', p: 'Routing', h: 'Routing', t: 'The first match wins.' },
    { u: '/wish', p: 'Notes', h: 'Notes', t: 'One wish each.' },
  ])
  const load = fromFiles(files)
  for (const [q, u] of [['classes', '/class'], ['boxes', '/box'], ['matches', '/match'], ['wishes', '/wish']]) expect((await search(q!, load)).map((r) => r.u), q).toEqual([u])
  expect((await search('classes binding', load)).map((r) => r.u)).toEqual(['/class']) // not last: a whole word
  expect((await search('match routing', load)).map((r) => r.u)).toEqual(['/match'])
  expect(marks('Each box', 'boxes')).toEqual([{ t: 'Each ', m: false }, { t: 'box', m: true }])
  expect(marks('two classes', 'class binding')).toEqual([{ t: 'two ', m: false }, { t: 'classes', m: true }])
})

test('#2032 named entities a .tscl page writes (&mdash; &rarr; &hellip; &copy; &eacute;) are decoded, not indexed as words', () => {
  const [s] = sectionsOf(page('<h1 id="a">Q &mdash; A</h1><p>Next &rarr; then&hellip; &copy; 2026 &eacute;t&eacute; &Eacute;&nbsp;&alpha;&Omega; &AMP; &unknownname;</p>'), '/a')
  expect(s).toEqual({ u: '/a', p: 'Q — A', h: 'Q — A', t: 'Next → then… © 2026 été É αΩ & &unknownname;' })
  expect(sectionsOf(page('<h1 id="b">B</h1><p>&amp;mdash; is written</p>'), '/b')[0]!.t).toBe('&mdash; is written') // decoded once
  const words = [...buildIndex([s!]).values()].join(' ')
  for (const name of ['mdash', 'rarr', 'hellip', 'copy', 'eacute']) expect(words, name).not.toContain(`"${name}"`)
})

test('#2032 a numeric entity past U+10FFFF, a surrogate or NUL is U+FFFD, not a crash of the build', () => {
  const [s] = sectionsOf(page('<h1 id="a">A</h1><p>bad &#x110000; &#99999999; &#xD800; &#0; ok &#x263A; &#9731;</p>'), '/a')
  expect(s!.t).toBe('bad \uFFFD \uFFFD \uFFFD \uFFFD ok ☺ ☃')
})

test('#2036 the 240-character cut never leaves half a surrogate pair in s-n.json', () => {
  const t = 'a'.repeat(238) + '😀' + 'b'.repeat(20) // the emoji at 238-239: a cut at 239 code units splits it
  const [s] = JSON.parse(buildIndex([{ u: '/e', p: 'E', h: 'E', t }]).get('s-0.json')!)
  expect(s.t.isWellFormed()).toBe(true)
  expect(s.t).toBe('a'.repeat(238) + '😀…')
})

test('#2036 text before a page\'s h1 joins the h1\'s result: one result per address', () => {
  const sections = sectionsOf(page('<p class="eyebrow">Guide</p><h1 id="start">Start</h1><p>Body</p><h2 id="more">More</h2><p>Rest</p>'), '/start')
  expect(sections).toEqual([
    { u: '/start', p: 'Start', h: 'Start', t: 'Guide Body' },
    { u: '/start#more', p: 'Start', h: 'More', t: 'Rest' },
  ])
})

test('#2036 review: a second h1 at the same address keeps its heading searchable in the one result', async () => {
  const sections = sectionsOf(page('<h1 id="intro">Intro</h1><p>Start</p><h1 id="auth">Authentication</h1><p>Tokens</p>'), '/p')
  expect(sections).toEqual([{ u: '/p', p: 'Intro', h: 'Intro', t: 'Start Authentication Tokens' }])
  expect((await search('authentication', fromFiles(buildIndex(sections)))).map((r) => r.u)).toEqual(['/p'])
})

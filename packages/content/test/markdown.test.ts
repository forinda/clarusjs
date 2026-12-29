// #42: Markdown pages become .tscl text: static HTML inside the layout, with components and anchors.
import { expect, test } from 'vitest'
import { compile } from 'clarusjs/compiler'
import markdown, { slugify, vitepressSlugify } from '../src/index.ts'

const md = markdown({ layout: '/src/layouts/docs.tscl' })
const page = (code: string, route = '/guide/intro') => md.toTscl(code, '/app/src/pages/guide/intro.md', { route, root: '/a', addDependency: () => {} })

test('frontmatter title and description go to the layout, with the route as path', () => {
  const out = page('---\ntitle: Intro\ndescription: "What it is, and why"\n---\n\nHello *world*.\n')
  expect(out).toBe([
    "@import cl-layout from '/src/layouts/docs.tscl'",
    '<cl-layout [...]="({ title: \'Intro\', description: \'What it is, and why\', path: \'/guide/intro\', frontmatter: JSON.parse(\'{\\u0022title\\u0022:\\u0022Intro\\u0022,\\u0022description\\u0022:\\u0022What it is, and why\\u0022}\') })"><p>Hello <em>world</em>.</p>',
    '</cl-layout>',
    '',
  ].join('\n'))
})

test('without a title in frontmatter, the first heading is the title; headings get ids and anchor links', () => {
  const out = page('# Getting started\n\n## Install it\n')
  expect(out).toContain('[...]="({ title: \'Getting started\', ')
  expect(out).toContain('<h1 id="getting-started" tabindex="-1">Getting started</h1>') // the title has no anchor link
  // #916·9a: the link sits after the heading, not in it, so the heading's name is its text alone
  expect(out).toContain('<div class="heading-wrap"><h2 id="install-it" tabindex="-1">Install it</h2>\n<a class="header-anchor" href="#install-it" aria-label="Permalink to Install it">#</a></div>')
})

test('template syntax in prose and code stays text: holes, directives and braces are escaped', () => {
  const out = page('Write `{{ count }}` or {{ x }}.\n\n@if is a directive.\n\n```\n{{ y }}\n@for (a of b) {}\n```\n')
  expect(out).not.toMatch(/\{\{/)
  expect(out).toContain('&#123;&#123; count }}')
  expect(out).toContain('<p>&#64;if is a directive.</p>')
  expect(out).not.toMatch(/@(if|for)\b/)
  // It still compiles: nothing in the output is read as a template.
  expect(() => compile(out, { file: 'pages/x.tscl', target: 'server' })).not.toThrow()
})

test('@import lines at the top pass through, so components can be used in the Markdown', () => {
  const out = page("@import callout from '../../components/callout.tscl'\n\n# Title\n\n<callout [type]=\"'tip'\">\n\nMarkdown **inside**.\n\n</callout>\n")
  expect(out.split('\n').slice(0, 2)).toEqual(["@import cl-layout from '/src/layouts/docs.tscl'", "@import callout from '../../components/callout.tscl'"])
  expect(out).toContain('<callout [type]="\'tip\'">\n<p>Markdown <strong>inside</strong>.</p>\n</callout>')
})

test('no layout renders the bare HTML (folder layouts still wrap it); layout: false in frontmatter, none at all; strings are quoted safely', () => {
  expect(markdown().toTscl('Plain.\n', '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })).toBe('<p>Plain.</p>\n')
  expect(page('---\nlayout: false\n---\nPlain.\n')).toBe('@layout none\n<p>Plain.</p>\n')
  const tricky = page('---\ntitle: "It\'s a \\"quote\\" \\\\ here"\n---\nx\n')
  expect(tricky).toContain('{ title: \'It\\\'s a \\u0022quote\\u0022 \\\\ here\', ')
})

test('#914: slugify keeps letters and digits of any script; Latin accents are still stripped', () => {
  expect(slugify('快速开始')).toBe('快速开始')
  expect(slugify('Начало работы 2')).toBe('начало-работы-2')
  expect(slugify('Café déjà vu')).toBe('cafe-deja-vu')
  expect(slugify('시작하기')).toBe('시작하기') // whole syllables, not decomposed jamo
  expect(slugify('हिन्दी पाठ')).toBe('हिन्दी-पाठ') // vowel signs are marks: kept
  // review #1471: letters and marks of other scripts that Unicode files as Common or Inherited (by their main script)
  expect(slugify('ユーザー')).toBe('ユーザー') // ー: Common, used by Hiragana and Katakana
  expect(slugify('كِتاب')).toBe('كِتاب') // kasra: Inherited, an Arabic mark
  expect(slugify('и\u0306мя')).toBe('имя'.replace('и', 'й')) // decomposed й recomposes
  // ...and Latin text slugs exactly as before #914: a whole run of marks off a Latin letter, µ (Greek once decomposed) dropped
  expect(slugify('a\u1ab5\u0301')).toBe('a')
  expect(slugify('µs timing')).toBe('s-timing')
  // Heading ids keep the script; theme-docs' search.test.ts checks its sections follow them.
  const out = page('## 安装\n\nText.\n\n## Настройка\n\nMore.\n')
  expect(out).toContain('id="安装"')
  expect(out).toContain('id="настройка"')
})

test('slugify: lowercase words joined with dashes; duplicates numbered', () => {
  expect(slugify('Hello, World!')).toBe('hello-world')
  expect(slugify('  CSS & @scope  ')).toBe('css-scope')
  const out = page('## Same\n\n## Same\n')
  expect(out).toContain('id="same"')
  expect(out).toContain('id="same-1"')
})

test('heading ids never collide, even with a heading that looks like a numbered duplicate', () => {
  const ids = [...page('## Same\n\n## Same\n\n## Same-1\n').matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1])
  expect(ids).toEqual(['same', 'same-1', 'same-1-1'])
})

test('#1497: a trailing {#id} sets the heading id, and leaves the text, anchor label and On this page', () => {
  const out = page('# Title {#top}\n\n## Install it {#setup}\n\n### Then {#setup}\n')
  expect(out).toContain('<h1 id="top" tabindex="-1">Title</h1>')
  expect(out).toContain('<h2 id="setup" tabindex="-1">Install it</h2>\n<a class="header-anchor" href="#setup" aria-label="Permalink to Install it">#</a>')
  expect(out).toContain('<h3 id="setup-1"') // a duplicate explicit id is numbered like a generated one
  expect(out).toContain(`title: 'Title'`)
  expect(out).toContain(`headings: [{ id: 'setup', text: 'Install it', level: 2 }, { id: 'setup-1', text: 'Then', level: 3 }]`)
})

test('#1497: {#id} counts only at the end, outside code, and only as a valid fragment', () => {
  const ids = (src: string) => [...page(src).matchAll(/<h2 id="([^"]*)"[^>]*>(.*?)<\/h2>/g)].map((m) => [m[1], m[2]])
  expect(ids('## Use `{#x}`\n\n## A {#b} c\n\n## Bad {#a b}\n\n## Bad {#a#b}\n\n## Ver {since=0.1.0} {#ver}\n')).toEqual([
    ['use-x', 'Use <code>{#x}</code>'],
    ['a-b-c', 'A {#b} c'],
    ['bad-a-b', 'Bad {#a b}'],
    ['bad-ab', 'Bad {#a#b}'],
    ['ver', 'Ver <span class="version" data-version="since">Since 0.1.0</span>'],
  ])
})

test('#1512: an id holds letters, digits, _ . : and -, read before Markdown can split it; others stay text', () => {
  const ids = (src: string) => [...page(src).matchAll(/<h2 id="([^"]*)"[^>]*>(.*?)<\/h2>/g)].map((m) => [m[1], m[2]])
  // emphasis would split these, and & % " < would need escaping in an href, search and the link checker
  expect(ids('## A {#_a_}\n\n## B {#__b__}\n\n## C {#v1.2:x-y_z}\n\n## Ü {#über}\n\n## `c` {#code}\n')).toEqual([
    ['_a_', 'A'],
    ['__b__', 'B'],
    ['v1.2:x-y_z', 'C'],
    ['über', 'Ü'],
    ['code', '<code>c</code>'],
  ])
  expect(ids('## Amp {#a&b}\n\n## Pct {#api%41}\n\n## Star {#a*b*c}\n')).toEqual([
    ['amp-ab', 'Amp {#a&amp;b}'],
    ['pct-api41', 'Pct {#api%41}'],
    ['star-abc', 'Star {#a<em>b</em>c}'],
  ])
})

test('component tags inside code spans and fences stay literal text', () => {
  const out = page("@import note from '../../components/note.tscl'\n\nUse `<note>` like this:\n\n```html\n<note [kind]=\"'tip'\">Hi</note>\n```\n\n<note>Real</note>\n")
  expect(out).toContain('<code>&lt;note&gt;</code>')
  // The fence is highlighted: its text (tags stripped) is the example as written.
  expect(out.replace(/<[^>]+>/g, '')).toContain('&#x3C;note [kind]="\'tip\'">Hi&#x3C;/note>')
  expect(out).toContain('<note>Real</note>')
  expect(out).not.toContain('cl-tag')
})

test('cl-layout is reserved for the generated layout import', () => {
  expect(() => page("@import cl-layout from '../../components/x.tscl'\n\nHi\n")).toThrow(/cl-layout is reserved/)
})

test('#113: relative links to page source files become their routes (anchors kept); others are left alone', () => {
  const out = markdown().toTscl(
    '[a](./setup.md) [b](../index.md#top) [c](./api/index.tscl) [d](/guide/x) [e](https://x.dev/y.md) [f](./notes.txt) [g](../../outside.md)',
    '/app/src/pages/guide/intro.md', { route: '/guide/intro', root: '/app', addDependency: () => {} },
  )
  expect(out).toContain('<a href="/guide/setup">a</a>')
  expect(out).toContain('<a href="/#top">b</a>')
  expect(out).toContain('<a href="/guide/api">c</a>')
  expect(out).toContain('<a href="/guide/x">d</a>')
  expect(out).toContain('<a href="https://x.dev/y.md">e</a>')
  expect(out).toContain('<a href="./notes.txt">f</a>')
  expect(out).toContain('<a href="../../outside.md">g</a>') // not a page: left for the link checker to report
})

test('CRLF: a closing fence with \\r\\n still ends the code, so later component tags are protected', () => {
  const out = page("@import note from '../../components/note.tscl'\r\n\r\n```html\r\n<b>x</b>\r\n```\r\n\r\n<note [kind]=\"'tip'\">Hi</note>\r\n")
  expect(out).toContain(`<note [kind]="'tip'">Hi</note>`)
})

test('#115: frontmatter head tags and titleTemplate: false become <cl-head>', () => {
  const out = page('---\ntitle: Home\ntitleTemplate: false\nhead:\n  - [meta, { name: robots, content: noindex }]\n  - [link, { rel: alternate, href: "/feed.xml?a=1&b={{x}}" }]\n---\n# Home\n')
  expect(out).toContain('<cl-head><title template="false">Home</title><meta name="robots" content="noindex"><link rel="alternate" href="/feed.xml?a=1&amp;b=&#123;&#123;x}}"></cl-head>')
  expect(() => compile(out.replace(/^@import.*\n/, '').replace(/<\/?cl-layout[^>]*>/g, ''), { file: 'pages/x.tscl', target: 'server' })).not.toThrow()
  expect(page('---\ntitle: Plain\n---\nx\n')).not.toContain('cl-head')
})

test('frontmatter jsonLd becomes JSON-LD scripts in <cl-head>, as JSON the template leaves alone', () => {
  const out = page('---\ntitle: T\njsonLd:\n  "@context": https://schema.org\n  "@type": Article\n  headline: "{{ not a hole }} </script>"\n---\nx\n')
  expect(out).toContain('<cl-head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"{\\u007b not a hole }} \\u003c/script\\u003e"}</script></cl-head>')
  // The JSON survives the template compiler unchanged.
  expect(compile(out.replace(/^@import.*\n/, '').replace(/<\/?cl-layout[^>]*>/g, ''), { file: 'pages/x.tscl', target: 'server' }).code).toContain('\\\\u007b not a hole')
})

test('#116: frontmatter image is the page social card image', () => {
  expect(page('---\ntitle: T\nimage: /cards/t.png\n---\nx\n')).toContain('<cl-head><meta property="og:image" content="/cards/t.png"></cl-head>')
})

test('frontmatter sitemap: false opts the page out of the sitemap', () => {
  expect(page('---\ntitle: T\nsitemap: false\n---\nx\n')).toContain('<cl-head><meta name="sitemap" content="false"></cl-head>')
})

test('review: frontmatter head scripts keep their content exactly (JSON-LD, inline code) and compile', async () => {
  const out = page(`---\ntitle: T\nhead:\n  - [script, { type: application/ld+json }, '{"@type":"Article","name":"a {{ b }} @c"}']\n  - [script, { async: true, src: "https://x.dev/a.js" }]\n  - [script, {}, "window.x = 'a@b' && 1 < 2"]\n---\nx\n`)
  const code = compile(out.replace(/^@import.*\n/, '').replace(/<\/?cl-layout[^>]*>/g, ''), { file: 'pages/x.tscl', target: 'server' }).code
  const { render } = await import(`data:text/javascript,${encodeURIComponent(code.replace(/from 'clarusjs\/runtime\/server'/, `from '${new URL('../../clarusjs/src/runtime/server.ts', import.meta.url).href}'`))}`)
  const html = render({})
  expect(html).toContain('<script type="application/ld+json">{"@type":"Article","name":"a {\\u007b b }} @c"}</script>')
  expect(html).toContain('<script async src="https://x.dev/a.js"></script>')
  expect(html).toContain("<script>window.x = 'a@b' && 1 < 2</script>")
})

test('review: a frontmatter title with {{ }} and @ stays text in <cl-head>', () => {
  const out = page('---\ntitle: "Use {{ x }} @if"\ntitleTemplate: false\n---\nx\n')
  expect(out).toContain('<cl-head><title template="false">Use &#123;&#123; x }} &#64;if</title></cl-head>')
})

test('#124: the layout gets the page headings (h2, h3) for its "On this page"', () => {
  const out = page("# Title\n\n## First part\n\n### A detail\n\n## Second 'part'\n\n#### Too deep\n")
  expect(out).toContain(`headings: [{ id: 'first-part', text: 'First part', level: 2 }, { id: 'a-detail', text: 'A detail', level: 3 }, { id: 'second-part', text: 'Second \\'part\\'', level: 2 }]`)
})

test('#157: steps: true wraps each h2 and what follows it in a <section class="step">, the intro stays outside', () => {
  const out = page('---\ntitle: Lesson\nsteps: true\n---\n# Lesson\n\nIntro.\n\n## Read\n\nText.\n\n### Detail\n\nMore.\n\n## Write\n\n```js\nx\n```\n')
  expect(out).toMatch(/<h1 id="lesson" tabindex="-1">Lesson<\/h1>\n<p>Intro\.<\/p>\n<section class="step" aria-labelledby="read">\n<div class="heading-wrap"><h2 id="read"/)
  expect(out).toMatch(/<p>More\.<\/p>\n<\/section>\n<section class="step" aria-labelledby="write">\n<div class="heading-wrap"><h2 id="write"/)
  expect(out).toMatch(/<\/pre><\/div>\n<\/section>\n<\/cl-layout>/)
  expect(out.match(/<section/g)).toHaveLength(2)
  expect(() => compile(out.replace(/^@import.*\n/, '').replace(/<\/?cl-layout[^>]*>/g, ''), { file: 'pages/x.tscl', target: 'server' })).not.toThrow()
  // Without it, no sections.
  expect(page('# A\n\n## B\n\nx\n')).not.toContain('<section')
})

test('#168: headings (On this page, lesson steps) are top-level only: a ## inside a blockquote is neither', () => {
  const out = page('---\nsteps: true\n---\n# L\n\n## Read\n\n> ## Note\n> quoted\n\n## Write\n\nx\n')
  expect(out).toContain(`headings: [{ id: 'read', text: 'Read', level: 2 }, { id: 'write', text: 'Write', level: 2 }]`)
  expect(out.match(/<section class="step"/g)).toHaveLength(2)
})

test('a verbatim element is left as written: its text is already shown as text, so it is not escaped twice', () => {
  const out = page('<p class="lead"><code verbatim>{{ }} @if</code> holes, and {{ x }} outside.</p>\n')
  expect(out).toContain('<code verbatim>{{ }} @if</code> holes, and &#123;&#123; x }} outside.')
  // The page shows {{ }} @if in the code element (not &#123;…), and the entities elsewhere decode to {{ x }}.
  const { code } = compile(out.replace(/^@import.*\n/, '').replace(/<\/?cl-layout[^>]*>/g, ''), { file: 'pages/x.tscl', target: 'server' })
  expect(code).toContain('<code>{{ }} @if</code> holes, and &#123;&#123; x }} outside.')
})

test('only a real verbatim attribute keeps an element as written, and never its opening tag', () => {
  const out = page('<p verbatim-x="1">{{ a }}</p>\n\n<p title="verbatim">{{ b }}</p>\n\n<code verbatim title="{{ c }} @d">{{ e }}</code>\n')
  expect(out).toContain('<p verbatim-x="1">&#123;&#123; a }}</p>')
  expect(out).toContain('<p title="verbatim">&#123;&#123; b }}</p>')
  expect(out).toContain('<code verbatim title="&#123;&#123; c }} &#64;d">{{ e }}</code>')
})

test('#390: frontmatter lastmod becomes the sitemap:lastmod marker (the build uses it, then strips it)', () => {
  expect(page('---\ntitle: News\nlastmod: 2026-11-01\n---\n# News\n')).toContain('<cl-head><meta name="sitemap:lastmod" content="2026-11-01"></cl-head>')
  expect(page("---\ntitle: News\nlastmod: '2026-11-01T09:30:00Z'\n---\n# News\n")).toContain('content="2026-11-01T09:30:00Z"')
})

test('#396 review: an empty lastmod still becomes a marker, so the build rejects it rather than using git\'s date', () => {
  expect(page("---\ntitle: News\nlastmod: ''\n---\n# News\n")).toContain('<meta name="sitemap:lastmod" content="">')
})

test('without a layout to pass them to, the title (templated) and description go in the page head', () => {
  const bare = markdown({}).toTscl('---\ntitle: Notes\ndescription: "A plain page"\n---\n\n# Notes\n', '/app/src/pages/notes.md', { route: '/notes', root: '/a', addDependency: () => {} })
  expect(bare).toContain('<cl-head><title data-cl-template>Notes</title><meta name="description" content="A plain page"></cl-head>')
  // layout: false too; titleTemplate: false keeps the title as written.
  const off = markdown({ layout: '/src/layouts/docs.tscl' }).toTscl('---\nlayout: false\ntitle: Bare\ntitleTemplate: false\n---\n\nHi\n', '/app/src/pages/bare.md', { route: '/bare', root: '/a', addDependency: () => {} })
  expect(off).toContain('<cl-head><title template="false">Bare</title></cl-head>')
  // With a layout, they go to it as before, not into the head.
  expect(page('---\ntitle: Intro\ndescription: d\n---\n\nHi\n')).not.toContain('<cl-head>')
})

test('#658: the layout gets the page\'s frontmatter as one prop', () => {
  const out = page('---\ntitle: It\'s "x"\nlessonLayout: split-reverse\ndate: 2026-01-01\ntags: [a, b]\n---\n# T\n')
  // A spread, so `clarusjs check` doesn't call it an unknown prop on layouts that don't declare it.
  const expr = out.match(/\[\.\.\.\]="([^"]*)"/)?.[1]
  expect(expr).toMatch(/^\(\{ title: .*, frontmatter: JSON\.parse\(/)
  expect(new Function(`return ${expr}`)().frontmatter).toEqual({ title: 'It\'s "x"', lessonLayout: 'split-reverse', date: '2026-01-01', tags: ['a', 'b'] })
  // No frontmatter, no prop.
  expect(page('# T\n')).not.toContain('frontmatter')
})

test('#1684: vitepressSlugify gives VitePress\'s ids: punctuation becomes a dash, a leading digit gets an underscore', () => {
  expect(vitepressSlugify('HTTPS and HTTP/2')).toBe('https-and-http-2')
  expect(vitepressSlugify("Codes are the library's")).toBe('codes-are-the-library-s')
  expect(vitepressSlugify('Columns kick/db maintains')).toBe('columns-kick-db-maintains')
  expect(vitepressSlugify('  Café — déjà vu!  ')).toBe('cafe-—-deja-vu') // VitePress keeps the em dash: not in its set
  expect(vitepressSlugify('2.0 release')).toBe('_2-0-release')
})

test('#1684: markdown({ slugify }) makes the heading ids; {#id} still wins, and repeats still get -1', () => {
  const vp = markdown({ layout: '/src/layouts/docs.tscl', slugify: vitepressSlugify })
  const out = vp.toTscl('# Title\n\n## HTTPS and HTTP/2\n\n## HTTPS and HTTP/2\n\n## Own one {#mine}\n', '/app/src/pages/guide/intro.md', { route: '/guide/intro', root: '/a', addDependency: () => {} })
  expect(out).toContain('<h2 id="https-and-http-2" ')
  expect(out).toContain('<h2 id="https-and-http-2-1" ')
  expect(out).toContain('<h2 id="mine" ')
  // The default is unchanged
  expect(page('## HTTPS and HTTP/2\n')).toContain('<h2 id="https-and-http2" ')
})

test('#914·9: GFM task lists: - [ ] and - [x] become disabled checkboxes, GitHub\'s classes on the list and items', () => {
  const out = page('- [ ] Write it\n- [x] Test it\n- Not a task\n\n1. [X] Ordered\n\n- [ ]no space, not a task\n')
  expect(out).toContain('<ul class="contains-task-list">\n<li class="task-list-item"><label><input type="checkbox" class="task-list-item-checkbox" disabled /> Write it</label></li>\n<li class="task-list-item"><label><input type="checkbox" class="task-list-item-checkbox" disabled checked /> Test it</label></li>\n<li>Not a task</li>')
  expect(out).toContain('<ol class="contains-task-list">\n<li class="task-list-item"><label><input type="checkbox" class="task-list-item-checkbox" disabled checked /> Ordered</label></li>')
  // The box is labelled by its item's text (axe: label), not by what's nested under it
  expect(page('- [ ] Parent\n  - [x] Child\n')).toContain('<li class="task-list-item"><label><input type="checkbox" class="task-list-item-checkbox" disabled /> Parent</label>\n<ul class="contains-task-list">')
  expect(out).toContain('<li>[ ]no space, not a task</li>')
  expect(() => compile(out, { file: 'pages/x.tscl', target: 'server' })).not.toThrow()
})

test('#914·9: ==text== is highlighted, as <mark>; not in code', () => {
  const out = page('Keep ==this part== in mind, not `==code==`.\n')
  expect(out).toContain('<p>Keep <mark>this part</mark> in mind, not <code>==code==</code>.</p>')
})

test('#914·9: definition lists, a term then lines starting ": "', () => {
  const out = page('Island\n: A component that runs in the browser.\n\nPage\n: A route.\n: Or a Markdown file.\n')
  expect(out).toContain('<dl>\n<dt>Island</dt>\n<dd>A component that runs in the browser.</dd>\n<dt>Page</dt>\n<dd>A route.</dd>\n<dd>Or a Markdown file.</dd>\n</dl>')
})

test('#914·9: footnotes: numbered references, the notes at the end with named links back; titles localize them', () => {
  const out = page('A note[^1] and another[^n].\n\nAgain[^1].\n\n[^1]: The note.\n[^n]: Named, *with* markup.\n')
  expect(out).toContain('A note<sup class="footnote-ref"><a href="#fn1" id="fnref1">[1]</a></sup>')
  expect(out).toContain('Again<sup class="footnote-ref"><a href="#fn1" id="fnref1:1">[1]</a></sup>') // a repeat keeps its number
  expect(out).toContain('<section class="footnotes" aria-label="Footnotes">')
  expect(out).toContain('<p>The note. <a href="#fnref1" class="footnote-backref" aria-label="Back to reference 1">↩︎</a> <a href="#fnref1:1" class="footnote-backref" aria-label="Back to reference 1 (2)">↩︎</a></p>')
  expect(() => compile(out, { file: 'pages/x.tscl', target: 'server' })).not.toThrow()
  const fr = markdown({ layout: '/src/layouts/docs.tscl', titles: { footnotes: 'Notes', footnoteBack: 'Retour à la référence' } })
  const local = fr.toTscl('Une note[^1].\n\n[^1]: La note.\n', '/app/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })
  expect(local).toContain('aria-label="Notes"')
  expect(local).toContain('aria-label="Retour à la référence 1"')
})

// #914·9: markdown-it plugins of the site's own (math, for a course), so this package needn't ship every syntax.
// A plugin's output is static HTML like the rest: {{ in it (a formula's own braces) is escaped, never a hole.
test('use: markdown-it plugins run after the built-in ones, with their options; their output stays static', () => {
  const dollars = (m: any, opts: { tag: string }) => {
    m.inline.ruler.before('escape', 'dollar', (state: any, silent: boolean) => {
      if (state.src[state.pos] !== '$') return false
      const end = state.src.indexOf('$', state.pos + 1)
      if (end < 0) return false
      if (!silent) state.push('dollar', '', 0).content = state.src.slice(state.pos + 1, end)
      state.pos = end + 1
      return true
    })
    m.renderer.rules.dollar = (tokens: any, i: number) => `<${opts.tag} class="tex">${tokens[i].content}</${opts.tag}>`
  }
  // a plugin may change what a built-in renders: it runs after them
  const louder = (m: any) => { m.renderer.rules.mark_open = () => '<mark class="loud">' }
  const page = markdown({ use: [[dollars, { tag: 'math' }], louder] })
  const out = page.toTscl('Let $\\frac{a}{{b}}$ be ==it==.\n', '/app/src/pages/m.md', { route: '/m', root: '/a', addDependency: () => {} })
  expect(out).toContain('<math class="tex">\\frac{a}&#123;&#123;b}}</math>')
  expect(out).toContain('<mark class="loud">it</mark>')
  expect(() => compile(out, { file: 'pages/m.tscl', target: 'server' })).not.toThrow()
})

// #1848 review: a plugin's own inline tokens (math) count as text where the page reads its headings and quiz choices
test('use: a plugin\'s inline tokens are text for the title, the heading anchors and quiz choices', () => {
  const tex = (m: any) => {
    m.inline.ruler.before('escape', 'tex', (state: any, silent: boolean) => {
      if (state.src[state.pos] !== '$') return false
      const end = state.src.indexOf('$', state.pos + 1)
      if (end < 0) return false
      if (!silent) state.push('math_inline', 'math', 0).content = state.src.slice(state.pos + 1, end)
      state.pos = end + 1
      return true
    })
    m.renderer.rules.math_inline = (tokens: any, i: number) => `<math><mi>${tokens[i].content}</mi></math>`
  }
  const page = (code: string) => markdown({ layout: '/src/layouts/docs.tscl', use: [tex], quizzes: 'everywhere' }).toTscl(code, '/app/src/pages/m.md', { route: '/m', root: '/a', addDependency: () => {} })
  const out = page('# Powers of $x^2$\n\n## Sums $a+b$\n')
  expect(out).toContain("title: 'Powers of x^2'")
  expect(out).toContain('aria-label="Permalink to Sums a+b"')
  const quiz = page('::: quiz Which is bigger for x > 1?\n- [ ] $x$\n- [x] $x^2$\n:::\n')
  expect(quiz).toContain('x^2')
  expect(quiz).not.toMatch(/value="0"[^>]*>\s*<\/label>/)
})

// #916·9: the page's h1 in the layout's title slot, so the layout can put "On this page" after it in reading order
test('titleSlot: a page\'s leading h1 goes in the layout\'s slot of that name, braces and all; other pages are as before', () => {
  const page = (code: string, options = {}) => markdown({ layout: '/src/layouts/docs.tscl', titleSlot: 'title', ...options }).toTscl(code, '/app/src/pages/m.md', { route: '/m', root: '/a', addDependency: () => {} })
  const out = page('# Sets {a, b}\n\nText.\n\n## More\n')
  expect(out).toContain(`@slot('title') {<h1 id="sets-a-b" tabindex="-1">Sets &#123;a, b&#125;</h1>\n}<p>Text.</p>`)
  expect(() => compile(out, { file: 'm.tscl', target: 'server' })).not.toThrow()
  expect(page('Intro first.\n\n# Late title\n')).not.toContain('@slot(') // only a page that starts with its h1
  expect(page('# T\n', { titleSlot: undefined })).not.toContain('@slot(')
  expect(markdown({ layout: false, titleSlot: 'title' }).toTscl('# T\n', '/app/src/pages/m.md', { route: '/m', root: '/a', addDependency: () => {} })).not.toContain('@slot(') // no layout, no slot
  expect(() => markdown({ titleSlot: 'a b' } as never)).toThrow(/titleSlot/)
})

test('#1970: frontmatter after a byte-order mark, empty frontmatter, and written ids reserved before made ones', () => {
  expect(page('\uFEFF---\ntitle: Bom\n---\n# x')).toContain("'Bom'")
  const empty = page('---\n---\n# Hi')
  expect(empty).not.toContain('<hr')
  const ids = [...page('## Intro\n\n## Intro\n\n## Other {#intro-1}\n').matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1])
  expect(ids).toEqual(['intro', 'intro-2', 'intro-1'])
})

test('#2048 a link to a .md page inside a (group) folder is its URL, the group left out, as the router serves it', () => {
  const at = (file: string, code: string) => md.toTscl(code, file, { route: '/x', root: '/app', addDependency: () => {} })
  const out = at('/app/src/pages/(docs)/guide/intro.md', '[a](./setup.md) [b](../../index.md) [c](../../(marketing)/(promo)/pricing.md#plans) [d](./(report).md) [e](../index.md)')
  // Each link by its text (#2048 review: two of them go to /)
  expect(out).toContain('<a href="/guide/setup">a</a>')
  expect(out).toContain('<a href="/">b</a>')
  expect(out).toContain('<a href="/pricing#plans">c</a>')
  expect(out).toContain('<a href="/guide/(report)">d</a>') // a file named (report) is a page at /(report): folders only
  expect(out).toContain('<a href="/">e</a>') // (docs)/index.md
})

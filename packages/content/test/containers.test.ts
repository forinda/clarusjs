// #111: ::: containers and GitHub alerts render to static HTML, or through your own component.
import { expect, test } from 'vitest'
import { compile } from 'clarusjs/compiler'
import markdown from '../src/index.ts'

const html = (code: string, options = {}) => markdown(options).toTscl(code, '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })

test('::: tip with the default title, and a custom title', () => {
  expect(html('::: tip\nUse **this**.\n:::\n')).toBe('<div class="custom-block tip"><p class="custom-block-title">Tip</p>\n<p>Use <strong>this</strong>.</p>\n</div>\n')
  expect(html('::: warning Read this first\nCareful.\n:::\n')).toContain('<div class="custom-block warning"><p class="custom-block-title">Read this first</p>')
})

test('::: details is a native <details>; containers nest; unknown types stay text', () => {
  expect(html('::: details Show me\nHidden.\n:::\n')).toBe('<details class="custom-block details"><summary>Show me</summary>\n<p>Hidden.</p>\n</details>\n')
  expect(html(':::: info\nOuter.\n\n::: tip\nInner.\n:::\n::::\n')).toMatch(/<div class="custom-block info">[\s\S]*<div class="custom-block tip">[\s\S]*Inner[\s\S]*<\/div>\n<\/div>/)
  expect(html('::: nope\nx\n:::\n')).toContain('<p>::: nope')
})

test('GitHub alerts map to the same blocks', () => {
  expect(html('> [!NOTE]\n> Remember this.\n')).toBe('<div class="custom-block info"><p class="custom-block-title">Note</p>\n<p>Remember this.</p>\n</div>\n')
  expect(html('> [!CAUTION]\n> Danger zone.\n')).toContain('<div class="custom-block danger"><p class="custom-block-title">Caution</p>')
  expect(html('> Just a quote.\n')).toBe('<blockquote>\n<p>Just a quote.</p>\n</blockquote>\n')
})

// #914·14: text after the marker is the block's title (as Obsidian and Starlight read it); inline Markdown in it is text
test('#914·14: an alert with text on its marker line takes it as its title', () => {
  expect(html('> [!TIP] Before you start\n> Install pnpm.\n')).toBe('<div class="custom-block tip"><p class="custom-block-title">Before you start</p>\n<p>Install pnpm.</p>\n</div>\n')
  expect(html('> [!WARNING] Use `<b>` & *not* this\n')).toBe('<div class="custom-block warning"><p class="custom-block-title">Use &lt;b&gt; &amp; not this</p>\n</div>\n')
})

test('titles can be localized', () => {
  expect(html('::: tip\nx\n:::\n', { titles: { tip: 'Astuce' } })).toContain('<p class="custom-block-title">Astuce</p>')
})

test('with a container component, blocks render through it; a title fills its title slot', () => {
  const opts = { layout: false as const, container: { tag: 'callout', from: '/src/components/callout.tscl' } }
  const out = markdown(opts).toTscl('::: tip\nUse it.\n:::\n\n::: danger Watch {{ out }} @here\nx\n:::\n', '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })
  expect(out.split('\n')[0]).toBe("@import callout from '/src/components/callout.tscl'")
  // Every block passes its resolved title (the type's default, a configured title or an alert's name).
  expect(out).toContain('<callout [type]="\'tip\'">@slot(\'title\') {Tip}\n<p>Use it.</p>\n</callout>')
  expect(out).toContain("<callout [type]=\"'danger'\">@slot('title') {Watch &#123;&#123; out &#125;&#125; &#64;here}")
  expect(() => compile(out, { file: 'pages/x.tscl', target: 'server' })).not.toThrow()
  // details stays a native <details> even with a component.
  expect(markdown(opts).toTscl('::: details\nx\n:::\n', '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })).toContain('<details class="custom-block details"><summary>Details</summary>')
})

test('a ::: inside a fenced example does not close the container', () => {
  expect(html('::: tip\n```text\n:::\n```\n\nStill inside.\n:::\n')).toMatch(/<div class="custom-block tip">[\s\S]*<p>Still inside\.<\/p>\n<\/div>\n$/)
})

test('#914: a ::: container interrupts a paragraph and sits in a list item', () => {
  expect(html('Intro:\n::: tip\nUse it.\n:::\n')).toBe('<p>Intro:</p>\n<div class="custom-block tip"><p class="custom-block-title">Tip</p>\n<p>Use it.</p>\n</div>\n')
  const list = html('- Step one\n  ::: tip\n  Inside.\n  :::\n- Step two\n')
  expect(list).toMatch(/<li>Step one<div class="custom-block tip"><p class="custom-block-title">Tip<\/p>\n<p>Inside\.<\/p>\n<\/div>\n<\/li>\n<li>Step two<\/li>/)
})

// #914·15: steps and a file tree, as plain HTML the theme styles with CSS (no JavaScript), and never through the
// callout component a site gives `container`
test('#914·15: ::: steps wraps its list; ::: file-tree is a labelled list, folders by their nested lists', () => {
  expect(html('::: steps\n1. Install\n2. Run\n:::\n')).toBe('<div class="steps">\n<ol>\n<li>Install</li>\n<li>Run</li>\n</ol>\n</div>\n')
  const tree = html('::: file-tree\n- src/\n  - index.md\n- vite.config.ts\n:::\n')
  expect(tree).toMatch(/^<div class="file-tree" role="group" aria-label="Files">\n<ul>\n<li>src\/\n<ul>\n<li>index\.md<\/li>\n<\/ul>\n<\/li>\n<li>vite\.config\.ts<\/li>\n<\/ul>\n<\/div>\n$/)
  expect(html('::: file-tree The project\n- a.ts\n:::\n')).toContain('aria-label="The project"')
  const withCallouts = markdown({ container: { tag: 'callout', from: './callout.tscl' } })
  expect(withCallouts.toTscl('::: steps\n1. One\n:::\n', '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })).toContain('<div class="steps">')
})

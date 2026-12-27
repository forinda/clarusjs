// #43: fenced code is highlighted at build time with Shiki: dual themes via CSS variables, notation, code groups.
import { expect, test } from 'vitest'
import { compile } from 'clarusjs/compiler'
import markdown from '../src/index.ts'

const md = (code: string, options = {}) => markdown(options).toTscl(code, '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })

test('a fenced block is highlighted with light and dark colours as CSS variables, no inline colours', () => {
  const out = md('```ts\nconst a: number = 1\n```\n')
  expect(out).toMatch(/^<div class="code-block language-ts"><span class="lang">ts<\/span><pre class="shiki shiki-themes github-light-default github-dark-default"/)
  expect(out).toContain('--shiki-light:')
  expect(out).toContain('--shiki-dark:')
  expect(out).not.toMatch(/style="color:/)
})

// A site of lessons with their projects' code was 90% highlight markup (4.6 MB pages): each token its own span with both
// colours, even text in the block's own colour, which the <pre> already gives it (.shiki span reads --shiki-light, and
// custom properties inherit).
const zig = '```zig\nconst std = @import("std");\npub fn main() !void {\n    const list = [_]u8{ 1, 2, 3 };\n    std.debug.print("{d}\\n", .{list.len});\n}\n```\n'

test('text in the block\'s own colour has no span: it takes the colour from the <pre>', () => {
  const out = md(zig)
  const pre = /<pre[^>]*style="--shiki-light:(#\w+);--shiki-dark:(#\w+)/.exec(out)!
  const own = new RegExp(`<span style="--shiki-light:${pre[1]};--shiki-dark:${pre[2]}">`, 'i')
  expect(out).not.toMatch(own)
  // the text is all there
  const text = out.replace(/<[^>]+>/g, '')
  for (const part of ['const std = ', '@import', 'pub fn main() !void', 'std.debug.print(', 'list.len']) expect(text.replace(/&#64;/g, '@')).toContain(part)
})

test('neighbouring tokens of one colour share a span', () => {
  const spans = [...md(zig).matchAll(/<span style="([^"]+)">[^<]*<\/span>(?=<span style="([^"]+)">)/g)]
  expect(spans.filter(([, a, b]) => a === b)).toEqual([])
})

test('tscl blocks are highlighted as templates, and stay static text that compiles', () => {
  const out = md('```tscl\n@if (on) { <b [x]="y">{{ n }}</b> }\n```\n')
  expect(out).toContain('<div class="code-block language-tscl">')
  expect(out).not.toMatch(/\{\{|@if/) // escaped: shown as text
  expect(out).toMatch(/&#64;<span style="--shiki-light:[^"]*">if</) // the @ in the block's colour, as in the editor
  expect(() => compile(out, { file: 'x.tscl', target: 'server' })).not.toThrow()
})

test('notation: {2} highlights a line; [!code ++] marks a diff line and the comment is removed', () => {
  const lines = md('```ts {2}\na()\nb()\n```\n').match(/<span class="line[^"]*">/g)!
  expect(lines).toEqual(['<span class="line">', '<span class="line highlighted">'])
  const diff = md('```ts\nold() // [!code --]\nnew() // [!code ++]\n```\n')
  expect(diff).toContain('<span class="line diff remove">')
  expect(diff).toContain('<span class="line diff add">')
  expect(diff).not.toContain('[!code')
})

test('an unknown language is plain escaped text; a title and :line-numbers are supported', () => {
  const out = md('```nope\n<a> & {{ b }}\n```\n')
  expect(out).toContain('<div class="code-block language-nope">')
  expect(out).toContain('&#x3C;a> &#x26; &#123;&#123; b }}')
  // #914·14: Expressive Code's title="…" names a block as [title] does
  expect(md('```ts title="vite.config.ts"\na()\n```\n')).toContain('<p class="code-title">vite.config.ts</p><span class="lang">ts</span>')
  // #1872 review: brackets inside the quoted title are part of it
  expect(md('```ts title="src/pages/[id].tscl"\na()\n```\n')).toContain('<p class="code-title">src/pages/[id].tscl</p>')
  const titled = md('```ts [vite.config.ts] :line-numbers\na()\nb()\n```\n')
  expect(titled).toContain('<div class="code-block language-ts line-numbers"><p class="code-title">vite.config.ts</p><span class="lang">ts</span>')
  expect(titled).toContain('<div class="line-numbers-column" aria-hidden="true"><span>1</span><span>2</span></div>')
})

test('::: code-group: radio tabs labelled from the titles, the first checked; no JavaScript needed', () => {
  const out = md('::: code-group\n```sh [pnpm]\npnpm add x\n```\n```sh [npm]\nnpm install x\n```\n:::\n')
  expect(out).toMatch(/^<div class="code-group" style="--tabs: 2"><input type="radio" name="cl-group-0" id="cl-group-0-0" checked><label for="cl-group-0-0">pnpm<\/label><div class="code-block language-sh">/)
  expect(out).toContain('<input type="radio" name="cl-group-0" id="cl-group-0-1"><label for="cl-group-0-1">npm</label>')
  expect(out.trimEnd()).toMatch(/<\/div>\n?<\/div>$/)
})

test('with copy: { tag, from }, each block gets your copy component', () => {
  const out = md('```ts\na()\n```\n', { copy: { tag: 'copy', from: '/src/components/copy.tscl' } })
  expect(out.split('\n')[0]).toBe("@import copy from '/src/components/copy.tscl'")
  // No label by default: a copy component that declares none stays valid (an undeclared prop is a check error).
  expect(out).toMatch(/<\/pre><copy attach="interaction" \/><\/div>/)
  expect(() => compile(out, { file: 'x.tscl', target: 'server' })).not.toThrow()
})

test("#916: with copy.label, the copy component gets the block's title, else its language, as label (so each button has its own name)", () => {
  const copy = { tag: 'copy', from: '/src/components/copy.tscl', label: true }
  expect(md('```ts [it\'s "a.ts"]\na()\n```\n', { copy })).toContain(`<copy attach="interaction" [label]="'it\\'s \\u0022a.ts\\u0022'" />`)
  expect(md('```\na()\n```\n', { copy })).toContain(`<copy attach="interaction" [label]="'text'" />`) // no language: text
  const out = md('```ts [a.ts]\na()\n```\n', { copy })
  expect(() => compile(out, { file: 'x.tscl', target: 'server' })).not.toThrow()
})

test('#122: the light theme\'s comments use an AA colour (#59636e), not #6e7781', () => {
  const out = markdown({ layout: false }).toTscl('```ts\n// a comment\n```\n', '/a/src/pages/x.md', { route: '/x', root: '/a', addDependency: () => {} })
  expect(out.toLowerCase()).toContain('--shiki-light:#59636e')
  expect(out.toLowerCase()).not.toContain('#6e7781')
})

test('#914: in a code group a tab label is no script name: shell commands stay unnumbered; a file title or #! is numbered', () => {
  const group = (first: string, code = 'pnpm add x') => md(`::: code-group\n\`\`\`sh [${first}]\n${code}\n\`\`\`\n\`\`\`sh [npm]\nnpm add x\n\`\`\`\n:::\n`, { lineNumbers: true })
  const count = (out: string) => out.match(/line-numbers-column/g)?.length ?? 0
  expect(count(group('pnpm'))).toBe(0)
  expect(count(group('deploy.sh'))).toBe(1)
  expect(count(group('pnpm', '#!/bin/sh\nls'))).toBe(1)
})

test('lineNumbers: true numbers every code block but shell ones; :no-line-numbers opts one out', () => {
  const numbered = (code: string) => md(code, { lineNumbers: true }).includes('line-numbers-column')
  expect(numbered('```ts\na()\n```\n')).toBe(true)
  expect(numbered('```tscl\n<p>x</p>\n```\n')).toBe(true)
  for (const lang of ['sh', 'bash', 'shell', 'zsh', 'console', 'powershell', 'ps1']) expect(numbered('```' + lang + '\nls\n```\n')).toBe(false)
  expect(numbered('```ts :no-line-numbers\na()\n```\n')).toBe(false)
  expect(numbered('```sh :line-numbers\nls\n```\n')).toBe(true) // asked for, on a shell block too
  // Off by default: only :line-numbers numbers a block.
  expect(md('```ts\na()\n```\n').includes('line-numbers-column')).toBe(false)
})

test('lineNumbers: a shell script is numbered (a file title, or a #! line); a command is not', () => {
  const numbered = (code: string) => md(code, { lineNumbers: true }).includes('line-numbers-column')
  expect(numbered('```bash [deploy.sh]\nset -e\npnpm build\n```\n')).toBe(true)
  expect(numbered('```bash\n#!/usr/bin/env bash\nset -e\n```\n')).toBe(true)
  expect(numbered('```sh\npnpm add clarusjs\n```\n')).toBe(false)
})

// A keyword in its own coloured span: highlighted (plain text is one span per line).
const keyword = (out: string, word: string) => new RegExp(`<span style="--shiki-light:#[0-9a-f]{6};--shiki-dark:#[0-9a-f]{6}">${word}</span>`, 'i').test(out)

test('zig is highlighted', () => {
  expect(keyword(md('```zig\nconst std = @import("std");\npub fn main() void {}\n```\n'), 'const')).toBe(true)
})

test('langs: a site adds Shiki grammars of its own (markdown({ langs: [rust] }))', async () => {
  const rust = (await import('shiki/langs/rust.mjs')).default
  const code = '```rust\nfn main() { let x = 1; }\n```\n'
  expect(keyword(md(code, { langs: rust }), 'fn')).toBe(true)
})

test('langs by name: loaded from content\'s own Shiki, so the site installs nothing; an unknown name is a clear error', () => {
  const code = '```go\nfunc main() { var x = 1 }\n```\n'
  expect(keyword(md(code, { langs: ['go'] }), 'func')).toBe(true)
  expect(() => md('', { langs: ['no-such-language'] })).toThrow('@clarusjs/content: Shiki has no grammar "no-such-language"')
  expect(() => md('', { langs: ['../evil'] })).toThrow('@clarusjs/content: Shiki has no grammar "../evil"')
})

test('with mermaid: { tag, from }, a ```mermaid block is its source in <pre class="mermaid">, not highlighted, with your diagram component', () => {
  const out = md('```mermaid\ngraph TD\n  A["{x} @y <b>"] --> B\n```\n\n```ts\na()\n```\n', { mermaid: { tag: 'diagram', from: '@clarusjs/theme-docs/mermaid.tscl' } })
  expect(out.split('\n')[0]).toBe("@import diagram from '@clarusjs/theme-docs/mermaid.tscl'")
  // The island first: attach="visible" fires when the diagram's top comes into view, not only once its whole source has
  // scrolled past (a tall one, or one already half in view, would otherwise show its source)
  expect(out).toContain('<div class="mermaid-diagram"><diagram attach="visible" /><pre class="mermaid" tabindex="0">graph TD\n  A[&quot;&#123;x&#125; &#64;y &lt;b&gt;&quot;] --&gt; B</pre></div>')
  expect(out).toContain('<div class="code-block language-ts">') // other blocks as before
})

test('without the mermaid option a ```mermaid block is code, as before; with it, a page without diagrams imports nothing', () => {
  expect(md('```mermaid\ngraph TD\n```\n')).toContain('<div class="code-block language-mermaid">')
  expect(md('```ts\na()\n```\n', { mermaid: { tag: 'diagram', from: '/x.tscl' } })).not.toContain('@import diagram')
})

test('a language Shiki has is loaded the first time a page uses it, by name or alias, with no langs option', () => {
  const lua = md('```lua\nlocal x = 1\n```\n')
  expect(lua).toContain('<div class="code-block language-lua">')
  expect(keyword(lua, 'local')).toBe(true)
  expect(keyword(md('```rb\ndef f\nend\n```\n'), 'def')).toBe(true) // Shiki's alias for ruby
})

test('a language Shiki doesn\'t have stays plain text, and a name that isn\'t one never reaches require()', () => {
  expect(md('```notalang\nx\n```\n')).toContain('<span class="line"><span>x</span></span>')
  expect(md('```../../etc\nx\n```\n')).toContain('<span class="line"><span>x</span></span>')
})

test('::: code-group NAME: a named group is marked to sync (data-sync), and with codeGroups: { tag, from } gets your sync component', () => {
  const src = '::: code-group sdk\n```ts [TypeScript]\na()\n```\n```py [Python]\na()\n```\n:::\n\n::: code-group\n```sh [pnpm]\nx\n```\n:::\n'
  const plain = md(src)
  expect(plain).toContain('<div class="code-group" style="--tabs: 2" data-sync="sdk"><input type="radio" name="cl-group-0" id="cl-group-0-0" checked>')
  expect(plain).toContain('<div class="code-group" style="--tabs: 1"><input type="radio" name="cl-group-1"') // unnamed: as before
  const synced = md(src, { codeGroups: { tag: 'codeTabs', from: '@clarusjs/theme-docs/code-tabs.tscl' } })
  expect(synced.split('\n')[0]).toBe("@import codeTabs from '@clarusjs/theme-docs/code-tabs.tscl'")
  expect(synced.match(/<codeTabs \/>/g)).toHaveLength(1) // the named group's, attached at once (it syncs)
  expect(synced).toMatch(/<div class="code-group" style="--tabs: 2" data-sync="sdk">[\s\S]*<codeTabs \/><\/div>/)
  // #1849: an unnamed group gets it too, attached once in view: a group that scrolls takes the wheel and centres the
  // picked tab (whether a group scrolls is the site's CSS, known only in the browser)
  expect(synced).toMatch(/<div class="code-group" style="--tabs: 1">[\s\S]*<codeTabs attach="visible" \/><\/div>/)
  expect(md('::: code-group\n```sh [a]\nx\n```\n:::\n', { codeGroups: { tag: 'codeTabs', from: '/x.tscl' } }).split('\n')[0]).toBe("@import codeTabs from '/x.tscl'")
  expect(md('::: code-group a"b\n```sh [a]\nx\n```\n:::\n')).toContain('data-sync="a&quot;b"')
})

test('review (#660): a fence named like an object property (constructor, __proto__) is plain text, not a crash', () => {
  for (const name of ['constructor', '__proto__', 'toString']) expect(md('```' + name + '\nx\n```\n')).toContain('<span class="line"><span>x</span></span>')
})

test('review (#660): only a written name syncs a code group, not a default title; any space but a newline separates it', () => {
  const opts = { titles: { 'code-group': 'Examples' }, codeGroups: { tag: 'codeTabs', from: '/x.tscl' } }
  const unnamed = md('::: code-group\n```sh [a]\nx\n```\n:::\n', opts)
  expect(unnamed).not.toContain('data-sync')
  expect(unnamed).toContain('<codeTabs attach="visible" />') // no sync, but the scrolling help (#1849)
  const nbsp = md('::: code-group sdk\n```sh [a]\nx\n```\n:::\n', opts)
  expect(nbsp).toContain('data-sync="sdk"')
  expect(nbsp.split('\n')[0]).toBe("@import codeTabs from '/x.tscl'")
})

test('C and C++ by their file extensions (.h, .hpp, .cc…), as <<< snippets name them, are highlighted', () => {
  for (const lang of ['h', 'hpp', 'hh', 'hxx', 'cc', 'cxx']) {
    const out = md('```' + lang + '\nint main(void) { return 0; }\n```\n')
    expect(out, lang).toContain('--shiki-light:')
    expect(out, lang).toMatch(/>int</)
  }
})

test('::: code-group :scroll or :wrap: one tab row that scrolls, or tabs that wrap; the sync name is the rest', () => {
  const group = (head: string) => md(`${head}\n\`\`\`sh [a]\nx\n\`\`\`\n\`\`\`sh [b]\ny\n\`\`\`\n\`\`\`sh [c]\nz\n\`\`\`\n:::\n`)
  expect(group('::: code-group :scroll')).toContain('<div class="code-group scroll" style="--tabs: 3">')
  expect(group('::: code-group pm :wrap')).toContain('<div class="code-group wrap" style="--tabs: 3" data-sync="pm">')
  expect(group('::: code-group :scroll pm')).toContain('<div class="code-group scroll" style="--tabs: 3" data-sync="pm">')
  // A tab count from the group's own blocks, not a nested group's or another group's
  expect(group('::: code-group')).toContain('<div class="code-group" style="--tabs: 3">')
})

test('review: :scroll and :wrap come out of a code group\'s name only; other text keeps its spaces as written', () => {
  const group = (head: string) => md(`${head}\n\`\`\`sh [a]\nx\n\`\`\`\n:::\n`)
  expect(group('::: code-group a  b :scroll')).toContain('class="code-group scroll" style="--tabs: 1" data-sync="a  b"')
  expect(group('::: code-group a :scroll b')).toContain('data-sync="a b"')
  expect(group('::: code-group :wrap')).not.toContain('data-sync')
  // A container's title is as written: two spaces stay two
  expect(md('::: tip Mind  the gap\nx\n:::\n')).toContain('Mind  the gap')
})

// #1390: a sample marked :playground gets a link that opens it in the playground (the code in the hash, deflate-raw and
// base64url, as the playground's share links): plain HTML, no script.
test(':playground links the block to the playground, its code in the link', async () => {
  const { inflateRawSync } = await import('node:zlib')
  const code = '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n'
  const out = md('```tscl :playground\n' + code + '```\n', { playground: { href: '/repl' } })
  const href = /<a class="open-playground" href="([^"]+)"[^>]*>Open in playground<\/a>/.exec(out)?.[1]
  expect(href).toMatch(/^\/repl#[A-Za-z0-9_-]+$/)
  const hash = href!.split('#')[1]!
  expect(inflateRawSync(Buffer.from(hash.replace(/-/g, '+').replace(/_/g, '/'), 'base64')).toString()).toBe(code)
  expect(() => compile(out, { file: 'x.tscl', target: 'server' })).not.toThrow()
  // Unmarked blocks, or no playground option: no link; the flag isn't shown either way.
  expect(md('```tscl\n' + code + '```\n', { playground: { href: '/repl' } })).not.toContain('open-playground')
  expect(md('```tscl :playground\n' + code + '```\n')).not.toContain('open-playground')
  expect(out.replace(/<[^>]+>/g, '')).not.toContain(':playground')
})

// A sample marked :embed is the playground itself, in an iframe at `href/embed`: the code to read, edit and run there.
test(':embed puts the playground in the page with the sample, in place of the block', async () => {
  const { inflateRawSync } = await import('node:zlib')
  const code = '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n'
  const out = md('```tscl :embed\n' + code + '```\n', { playground: { href: '/repl' } })
  const frame = /<iframe class="playground-embed" src="([^"]+)" title="([^"]+)" loading="lazy"><\/iframe>/.exec(out)
  expect(frame?.[1]).toMatch(/^\/repl\/embed#[A-Za-z0-9_-]+$/)
  expect(frame?.[2]).toBe('Playground')
  expect(inflateRawSync(Buffer.from(frame![1]!.split('#')[1]!, 'base64url')).toString()).toBe(code)
  expect(out).not.toContain('code-block')
  expect(() => compile(out, { file: 'x.tscl', target: 'server' })).not.toThrow()
  // A titled block names its frame; with no playground option it stays a code block.
  expect(md('```tscl :embed [Notes]\n' + code + '```\n', { playground: { href: '/repl' } })).toContain('title="Playground: Notes"')
  expect(md('```tscl :embed\n' + code + '```\n')).toContain('code-block')
})

test('#1191: {.name} in a fence\'s info adds classes to its block, beside {1,3} highlights; others are not classes', () => {
  const error = md('```text {.error}\nerror: oops\n```\n')
  expect(error).toContain('<div class="code-block language-text error">')
  const both = md('```ts {2} {.diff .wide}\na()\nb()\n```\n')
  expect(both).toContain('<div class="code-block language-ts diff wide">')
  expect(both).toMatch(/class="line highlighted[^"]*"><span[^>]*>b/)
  expect(md('```ts {.a"onload=x}\na()\n```\n')).toContain('<div class="code-block language-ts">')
})

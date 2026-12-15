// #1153: toMarkdown(), with no DOM (as on a server): every built-in node and mark, text escaped, marks nested and
// joined across neighbours, and an extension's own.
import { expect, test } from 'vitest'
import { defineExtension } from '../src/core/extension.ts'
import { buildSchema } from '../src/core/schema.ts'
import { richTextExtensions } from '../src/extensions/blocks.ts'
import { composerExtensions } from '../src/extensions/composer.ts'
import { toMarkdown } from '../src/markdown.ts'
import { validate } from '../src/server.ts'

const rich = richTextExtensions()
const md = (html: string, exts = rich) => {
  const r = validate(html, exts, { format: 'html' })
  if (!r.ok) throw new Error(r.error)
  return toMarkdown(r.doc, exts)
}

test('blocks: headings, paragraphs, quotes, rules, code, lists (nested, ordered from their start, tasks)', () => {
  expect(md('<h2>Title</h2><p>One</p><blockquote><p>a</p><p>b</p></blockquote><hr><pre><code>x = 1\n  y</code></pre>')).toBe(
    '## Title\n\nOne\n\n> a\n>\n> b\n\n---\n\n```\nx = 1\n  y\n```')
  expect(md('<ul><li><p>a</p><ul><li><p>b</p></li></ul></li><li><p>c</p></li></ul><ol start="3"><li><p>x</p></li><li><p>y</p></li></ol>')).toBe(
    '- a\n  - b\n- c\n\n3. x\n4. y')
  expect(md('<ul data-type="task-list"><li data-checked="true"><p>done</p></li><li data-checked="false"><p>todo</p></li></ul>')).toBe('- [x] done\n- [ ] todo')
})

test('inline: marks nest and join across neighbours; links, images, code, line breaks; text is escaped', () => {
  expect(md('<p><strong>bold <em>both</em></strong> <s>gone</s> <code>a*b</code></p>')).toBe('**bold _both_** ~~gone~~ `a*b`')
  expect(md('<p><a href="https://x.dev/a_(b)">site</a> <img src="https://x.dev/i.png" alt="pic"></p>')).toBe('[site](https://x.dev/a_\\(b\\)) ![pic](https://x.dev/i.png)')
  expect(md('<p>line<br>next</p>')).toBe('line\\\nnext')
  expect(md('<p>2 * 3 = _six_ [not a link] # not a heading</p>')).toBe('2 \\* 3 = \\_six\\_ \\[not a link\\] # not a heading')
  expect(md('<p># heading-like</p><p>- list-like</p><p>1. ordered-like</p><p>&gt; quote-like</p>')).toBe('\\# heading-like\n\n\\- list-like\n\n1\\. ordered-like\n\n\\> quote-like')
  expect(md('<p>tick ` inside</p><p><code>has ` tick</code></p>')).toBe('tick \\` inside\n\n`` has ` tick ``')
})

test('a mention is its text; a JSON value or a document works the same', () => {
  const exts = composerExtensions()
  const json = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi ' }, { type: 'mention', attrs: { id: 'u1', label: 'Mara' } }] }] }
  expect(toMarkdown(json, exts)).toBe('hi @Mara')
  expect(toMarkdown(buildSchema(exts).nodeFromJSON(json), exts)).toBe('hi @Mara')
})

test('an extension adds its own: a node\'s markdown(), a mark\'s open and close; one without gives its text', () => {
  const variable = defineExtension({
    name: 'variable',
    nodes: { variable: { inline: true, group: 'inline', atom: true, attrs: { name: {} }, parseDOM: [{ tag: 'span[data-var]', getAttrs: (d) => ({ name: (d as HTMLElement).dataset.var }) }], render: (n) => ['span', { 'data-var': n.attrs.name }, n.attrs.name], markdown: (n) => `{{${n.attrs.name}}}` } },
    marks: { highlight: { parseDOM: [{ tag: 'mark' }], render: () => ['mark', 0], markdown: { open: '==', close: '==' } } },
  })
  const callout = defineExtension({ name: 'callout', nodes: { callout: { content: 'paragraph+', group: 'block', parseDOM: [{ tag: 'aside' }], render: () => ['aside', 0] } } })
  const exts = [...composerExtensions(), variable, callout]
  expect(md('<p>Dear <span data-var="name">name</span>, <mark>note</mark></p><aside><p>plain</p></aside>', exts)).toBe('Dear {{name}}, ==note==\n\nplain')
})

test('security: a leaf\'s text is escaped, an unsafe URL is never written, and a newline in text starts no block', () => {
  const exts = [...composerExtensions(), ...richTextExtensions().filter((e) => e.name === 'image')]
  const para = (...content: unknown[]) => ({ type: 'doc', content: [{ type: 'paragraph', content }] })
  // a mention's label is data: [x](javascript:…) in it stays text
  expect(toMarkdown(para({ type: 'mention', attrs: { id: 'u', label: 'x](javascript:alert(1))' } }), exts)).toBe('@x\\](javascript:alert(1))')
  // JSON that skipped validate(): a javascript: href or src isn't written
  const link = { type: 'text', text: 'go', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }
  expect(toMarkdown(para(link), exts)).toBe('[go]()')
  expect(toMarkdown(para({ type: 'image', attrs: { src: ' JaVaScRiPt:alert(1)', alt: 'x' } }), exts)).toBe('![x]()')
  // a newline inside a text node is a space: it can't start a heading or a list
  expect(toMarkdown(para({ type: 'text', text: 'a\n# not a heading\n- nor a list' }), exts)).toBe('a # not a heading - nor a list')
})

test('security: an entity in a URL can\'t turn into a scheme once a Markdown renderer decodes it; every line ending is a space', () => {
  const exts = composerExtensions()
  const para = (...content: unknown[]) => ({ type: 'doc', content: [{ type: 'paragraph', content }] })
  const link = (href: string) => ({ type: 'text', text: 'go', marks: [{ type: 'link', attrs: { href } }] })
  expect(toMarkdown(para(link('javascript&colon;alert(1)')), exts)).toBe('[go](javascript\\&colon;alert\\(1\\))')
  expect(toMarkdown(para(link('https://x.dev/?a=1&b=2')), exts)).toBe('[go](https://x.dev/?a=1\\&b=2)') // \& is a plain &
  expect(toMarkdown(para({ type: 'text', text: 'a\r# b - c > d' }), exts)).toBe('a # b - c > d')
})

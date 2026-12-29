// The .tscl grammars, tokenized as VS Code would (Shiki runs the same TextMate engine), on small cases and on every
// template of the docs site and the theme: the scopes each construct gets.
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHighlighter, type LanguageRegistration } from 'shiki'
import { beforeAll, expect, test } from 'vitest'

const read = (file: string) => JSON.parse(readFileSync(resolve(import.meta.dirname, '..', file), 'utf8'))
const main = { ...read('syntaxes/tscl.tmLanguage.json'), name: 'tscl', embeddedLangs: ['html', 'typescript', 'css'] } as LanguageRegistration
const bindings = { ...read('syntaxes/tscl-bindings.tmLanguage.json'), name: 'tscl-bindings', injectTo: ['text.html.tscl'] } as LanguageRegistration

let highlighter: Awaited<ReturnType<typeof createHighlighter>>
beforeAll(async () => {
  highlighter = await createHighlighter({ themes: ['github-dark'], langs: ['html', 'typescript', 'css', main, bindings] })
})

/**
 * Each token's text and its innermost scopes (all scopes joined). No time limit: Shiki tokenizes each line twice (scopes,
 * then colours), and a slow CI machine that stops one pass early (500 ms by default) crashes it on mismatched tokens.
 */
function tokens(code: string): { text: string; scopes: string }[] {
  return highlighter.codeToTokens(code, { lang: 'tscl' as never /* loaded above, not one Shiki bundles */, theme: 'github-dark', includeExplanation: true, tokenizeTimeLimit: 0 }).tokens.flat().flatMap((t) =>
    (t.explanation ?? []).map((e) => ({ text: e.content, scopes: e.scopes.map((s) => s.scopeName).join(' ') })))
}
/** The scopes of the first token whose text is `text` (after `after`, when given). */
function scopesOf(code: string, text: string, after?: string): string {
  const list = tokens(code)
  const from = after ? list.findIndex((t) => t.text.trim() === after) + 1 : 0
  const hit = list.slice(from).find((t) => t.text.trim() === text)
  if (!hit) throw new Error(`no token "${text}" in:\n${list.map((t) => `${JSON.stringify(t.text)} ${t.scopes}`).join('\n')}`)
  return hit.scopes
}

test('{{-- comments --}}', () => {
  expect(scopesOf('{{-- a note --}}\n<p></p>\n', 'a note')).toContain('comment.block.tscl')
})

test('directives: @import, @input and @model with TypeScript types, @type and @interface', () => {
  const src = "@import card from './card.tscl'\n@import type { User } from './user.ts'\n@input user: User\n@model value: string = ''\n@type Size = 'sm' | 'lg'\n@interface Named {\n  name: string\n}\n<p></p>\n"
  expect(scopesOf(src, 'import')).toContain('keyword.control.import.tscl')
  expect(scopesOf(src, 'card')).toContain('variable.other.readwrite.alias.tscl')
  expect(scopesOf(src, './card.tscl')).toMatch(/string\.quoted/)
  expect(scopesOf(src, 'input')).toContain('storage.type.tscl')
  expect(scopesOf(src, 'user')).toContain('variable.parameter.tscl')
  expect(scopesOf(src, 'User', 'user')).toContain('entity.name.type')
  expect(scopesOf(src, 'model')).toContain('storage.type.tscl')
  expect(scopesOf(src, 'string', 'value')).toContain('support.type.primitive')
  expect(scopesOf(src, 'Size')).toContain('entity.name.type.tscl')
  expect(scopesOf(src, 'Named')).toContain('entity.name.type.tscl')
  expect(scopesOf(src, 'name')).toContain('meta.directive.type.tscl') // the interface body, across lines
  expect(scopesOf(src, 'p')).toContain('entity.name.tag') // the template after the directives is HTML again
})

test('#1315: @placeholder is a flow keyword, as @else is', () => {
  expect(scopesOf('@if (a) {<p>a</p>} @placeholder {<p>…</p>}\n', 'placeholder')).toContain('keyword.control.flow.tscl')
})

test('holes and blocks: {{ expression }}, @if/@else/@for with TypeScript inside, @empty, @slot', () => {
  const src = "@if (user.admin) {<b>{{ user.name.toUpperCase() }}</b>} @else {<i>guest</i>}\n@for (item of items; track item.id) {<li>{{ item }}</li>} @empty {<li>none</li>}\n<card>@slot('title') {Hi}</card>\n"
  expect(scopesOf(src, 'if')).toContain('keyword.control.flow.tscl')
  expect(scopesOf(src, 'user')).toContain('meta.embedded.expression.tscl')
  expect(scopesOf(src, 'toUpperCase')).toContain('entity.name.function')
  expect(scopesOf(src, '{{')).toContain('punctuation.section.embedded.begin.tscl')
  expect(scopesOf(src, 'else')).toContain('keyword.control.flow.tscl')
  expect(scopesOf(src, 'of')).toContain('keyword.control.flow.tscl')
  expect(scopesOf(src, 'track')).toContain('keyword.control.flow.tscl')
  expect(scopesOf(src, 'empty')).toContain('keyword.control.flow.tscl')
  expect(scopesOf(src, 'slot')).toContain('keyword.control.flow.tscl')
})

test('@transition is a block keyword, its arguments TypeScript', () => {
  const src = "@transition ('fade', { mode: 'out-in' }) {\n  @if (open) {<p>A</p>}\n}\n"
  expect(scopesOf(src, 'transition')).toContain('keyword.control.flow.tscl')
  expect(scopesOf(src, 'mode')).toContain('meta.embedded.expression.tscl')
  expect(scopesOf('@transition {\n  @if (open) {<p>A</p>}\n}\n', 'transition')).toContain('keyword.control.flow.tscl')
})

test('bindings inside tags: [prop], (event), [(model)] and {{ }} in attribute values hold TypeScript', () => {
  const src = '<button [disabled]="!ok" (click)="count++; save($event)" class="b {{ size }}">go</button>\n<field [(value)]="form.name" />\n'
  expect(scopesOf(src, 'disabled')).toContain('entity.other.attribute-name.tscl')
  expect(scopesOf(src, 'ok')).toContain('meta.embedded.expression.tscl')
  expect(scopesOf(src, 'click')).toContain('meta.attribute.event.tscl')
  expect(scopesOf(src, 'save')).toContain('entity.name.function')
  expect(scopesOf(src, 'size')).toContain('meta.embedded.expression.tscl')
  expect(scopesOf(src, 'value')).toContain('meta.attribute.model.tscl')
  expect(scopesOf(src, 'form')).toContain('meta.embedded.expression.tscl')
})

test('<script> is TypeScript; <style> is CSS', () => {
  const src = '<script>\n  let count = state(0)\n</script>\n<style>\n  p { color: red; }\n</style>\n<p>{{ count }}</p>\n'
  expect(scopesOf(src, 'let')).toContain('source.ts')
  expect(scopesOf(src, 'state')).toContain('entity.name.function')
  expect(scopesOf(src, 'color')).toContain('source.css')
})

test('every template in the docs site and the theme tokenizes, with no TypeScript left open at the end', () => {
  const roots = ['../docs/src', '../theme-docs/src'].map((r) => resolve(import.meta.dirname, '..', r))
  const files = roots.flatMap((root) => (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.tscl')).map((f) => resolve(root, f)))
  expect(files.length).toBeGreaterThan(30)
  for (const file of files) {
    const list = tokens(`${readFileSync(file, 'utf8')}\n<p>end</p>\n`)
    // A rule that never closed (a hole, a binding, a directive) would swallow the closing HTML as TypeScript.
    expect(list.at(-2)?.scopes ?? '', file).toMatch(/entity\.name\.tag|punctuation\.definition\.tag/)
  }
}, 30_000) // it tokenizes every template in the docs site and the theme: seconds on a slow runner

test('component tags (<card>, <my-card>) are tags, not unrecognized HTML; HTML tags stay HTML', () => {
  const src = '<card [title]="x" class="a">hi</card>\n<my-card a="1" />\n<div id="d"><select></select></div>\n'
  for (const name of ['card', 'my-card']) {
    const scopes = scopesOf(src, name)
    expect(scopes).toContain('entity.name.tag')
    expect(scopes).not.toContain('invalid')
  }
  expect(scopesOf(src, 'class')).toContain('entity.other.attribute-name')
  expect(scopesOf(src, 'title')).toContain('meta.attribute.property.tscl') // bindings still work in components
  expect(scopesOf(src, 'div')).toContain('entity.name.tag.html')
  expect(scopesOf(src, 'div')).not.toContain('component')
  expect(scopesOf(src, 'select')).not.toContain('component')
})

test('review #233: a one-line directive ends at its line; the next line is template', () => {
  const src = '@input title: string\nHello {{ title }}\n@type Size = \'sm\'\nBye <b>x</b>\n'
  expect(scopesOf(src, 'Hello')).not.toContain('meta.directive')
  expect(scopesOf(src, 'Bye')).not.toContain('meta.directive')
})

test('review #233: language-configuration.json is valid JSON', () => {
  expect(() => JSON.parse(readFileSync(resolve(import.meta.dirname, '../language-configuration.json'), 'utf8'))).not.toThrow()
})

test('#430: @await, @then and @catch are control keywords, with TypeScript in their parentheses', () => {
  const src = "@await (load(id)) {<i>…</i>} @then (rows) {<b>{{ rows.length }}</b>} @catch (e) {<u>{{ e }}</u>}\n"
  for (const word of ['await', 'then', 'catch']) expect(scopesOf(src, word)).toContain('keyword.control.flow.tscl')
  expect(scopesOf(src, 'load')).toContain('meta.embedded.expression.tscl')
})

test('<script lang="ts"> and <script server>: the attributes are coloured like any HTML attribute', () => {
  const src = '<script lang="ts" server>\n  let n = 1\n</script>\n<p></p>\n'
  expect(scopesOf(src, 'lang')).toContain('entity.other.attribute-name')
  expect(scopesOf(src, 'ts')).toContain('string.quoted.double')
  expect(scopesOf(src, 'server')).toContain('entity.other.attribute-name')
  // The body is still TypeScript.
  expect(scopesOf(src, 'let')).toContain('source.ts')
})

test('#430: <script server> is TypeScript, like <script>', () => {
  const src = "<script server>\n  const posts = await load()\n</script>\n<p>{{ posts.length }}</p>\n"
  expect(scopesOf(src, 'const')).toContain('source.ts')
  expect(scopesOf(src, 'await')).toContain('source.ts')
})

test('#455: @slot(\'row\', { item }): the keyword, the slot name, and the names it receives as TypeScript', () => {
  const src = "<list>@slot('row', { item, index }) {<b>{{ item.name }}</b>}</list>\n"
  expect(scopesOf(src, 'slot')).toContain('keyword.control.flow.tscl')
  expect(scopesOf(src, 'item')).toContain('meta.embedded.expression.tscl')
})

test('#442 @event (with a TypeScript type, or none) and #456 @layout none are directives', () => {
  const src = "@layout none\n@event change: { value: string }\n@event close\n<p></p>\n"
  expect(scopesOf(src, 'event')).toContain('storage.type.tscl')
  expect(scopesOf(src, 'change')).toContain('variable.parameter.tscl')
  expect(scopesOf(src, 'string', 'value')).toContain('support.type.primitive')
  expect(scopesOf(src, 'close')).toContain('variable.parameter.tscl')
  expect(scopesOf(src, 'layout')).toContain('storage.type.tscl')
  expect(scopesOf(src, 'none')).toContain('constant.language.tscl')
  expect(scopesOf(src, 'p')).toContain('entity.name.tag')
})

test('#465 @context is a directive with a TypeScript type', () => {
  const src = "@context tone: string\n<p></p>\n"
  expect(scopesOf(src, 'context')).toContain('storage.type.tscl')
  expect(scopesOf(src, 'tone')).toContain('variable.parameter.tscl')
  expect(scopesOf(src, 'string', 'tone')).toContain('support.type.primitive')
})

test('#585: let in a @for header is a keyword like of and track', () => {
  const src = '@for (row of rows; track $index; let r = $index) {<i>{{ r }}</i>}\n'
  expect(scopesOf(src, 'let')).toContain('keyword.control.flow.tscl')
})

test('20,000 nested brackets on one line tokenize in well under a second, with the bindings injection active', () => {
  const deep = '{'.repeat(20_000)
  for (const src of [deep, `<p>{{ ${deep} }}</p>`, `<p [x]="${deep}"></p>`, `<script>${deep}</script>`, `<script>\n${deep}\n</script>`]) {
    const start = performance.now()
    tokens(`${src}\n<p>end</p>\n`)
    expect(performance.now() - start, src.slice(0, 12)).toBeLessThan(2_000)
  }
  // An ordinary line with brackets keeps its highlighting.
  expect(scopesOf('<p [x]="{ a: [1, (2)] }"></p>\n', 'a')).toContain('meta.embedded.expression.tscl')
}, 120_000)

// #880: the rest of the audit's mis-highlighting
test('#880·5: <script> attributes are attributes with string values', () => {
  const src = '<script lang="ts" server>\n  let x = 1\n</script>\n<p></p>\n'
  expect(scopesOf(src, 'lang')).toContain('entity.other.attribute-name')
  expect(scopesOf(src, 'ts')).toContain('string.quoted.double')
  expect(scopesOf(src, 'server')).toContain('entity.other.attribute-name')
})

test('#880·12: an object literal first in a hole or a binding is an object, not a block', () => {
  expect(scopesOf("<p [format]=\"{ style: 'currency' }\"></p>\n", 'style')).toContain('meta.objectliteral.ts')
  expect(scopesOf("<p>{{ { a: 1 }.a }}</p>\n", 'a')).toContain('meta.objectliteral.ts')
})

test('#880·13: @empty and @else in prose stay text', () => {
  expect(tokens('<p>write to user@empty.com</p>\n').filter((t) => t.scopes.includes('keyword.control'))).toEqual([])
  expect(scopesOf('@for (x of xs; track x) {\n  <p></p>\n} @empty {\n  <p>none</p>\n}\n', 'empty')).toContain('keyword.control')
})

test('#880·9: a verbatim element shows its content as text', () => {
  const src = '<pre verbatim>\n@if (x) { {{ y }} }\n</pre>\n<p>{{ z }}</p>\n'
  expect(scopesOf(src, '@if (x) { {{ y }} }')).toBe('text.html.tscl meta.element.verbatim.tscl')
  expect(scopesOf(src, 'z')).toContain('meta.embedded.expression.tscl')
})

test('#880·6: template syntax inside <svg> and <math> is highlighted as elsewhere', () => {
  const src = '<svg viewBox="0 0 10 10">\n  @for (p of points; track p.x) {\n    <circle [attr.cx]="p.x" (click)="pick(p)" />\n  }\n  <text>{{ label }}</text>\n</svg>\n'
  expect(scopesOf(src, 'for')).toContain('keyword.control')
  expect(scopesOf(src, 'label')).toContain('meta.embedded.expression.tscl')
  expect(scopesOf(src, 'click')).toContain('entity.other.attribute-name')
})

test('#880·2: a ```tscl fence in Markdown is highlighted with the template grammar', async () => {
  const md = { ...read('syntaxes/tscl-markdown.tmLanguage.json'), name: 'tscl-markdown', injectTo: ['text.html.markdown'] } as LanguageRegistration
  await highlighter.loadLanguage('markdown', md)
  const out = highlighter.codeToTokens('# Title\n\n```tscl\n@if (open) {\n  <p>{{ name }}</p>\n}\n```\n', { lang: 'markdown', theme: 'github-dark', includeExplanation: true, tokenizeTimeLimit: 0 })
  const scopes = out.tokens.flat().flatMap((t) => (t.explanation ?? []).map((e) => ({ text: e.content.trim(), scopes: e.scopes.map((s) => s.scopeName).join(' ') })))
  expect(scopes.find((t) => t.text === 'if')?.scopes).toContain('keyword.control.flow.tscl')
  expect(scopes.find((t) => t.text === 'name')?.scopes).toContain('meta.embedded.expression.tscl')
})

// #1884 review: edge cases of the #880 grammar changes
async function markdown(code: string, withBindings = false) {
  const md = { ...read('syntaxes/tscl-markdown.tmLanguage.json'), name: 'tscl-markdown', injectTo: ['text.html.markdown'] } as LanguageRegistration
  const pkg = read('package.json') as { contributes: { grammars: { scopeName: string; injectTo?: string[] }[] } }
  const injectTo = pkg.contributes.grammars.find((g) => g.scopeName === 'text.html.tscl.bindings')!.injectTo!
  const hl = await createHighlighter({ themes: ['github-dark'], langs: ['html', 'typescript', 'css', main, ...(withBindings ? [{ ...bindings, injectTo }] : []), 'markdown', md] })
  return hl.codeToTokens(code, { lang: 'markdown', theme: 'github-dark', includeExplanation: true, tokenizeTimeLimit: 0 }).tokens.flat()
    .flatMap((t) => (t.explanation ?? []).map((e) => ({ text: e.content.trim(), scopes: e.scopes.map((s) => s.scopeName).join(' ') })))
}

test('review: binding text inside <svg> content stays text and ends there', () => {
  const src = '<svg><text>Use [x]=" here</text></svg>\n<p>{{ y }}</p>\n'
  expect(tokens(src).filter((t) => t.scopes.includes('meta.attribute.property.tscl'))).toEqual([])
  expect(scopesOf(src, 'y')).toContain('meta.embedded.expression.tscl')
  // A real binding on an svg child stays one.
  expect(scopesOf('<svg><circle [attr.cx]="p.x" /></svg>\n', 'attr.cx')).toContain('entity.other.attribute-name.tscl')
  expect(scopesOf('<svg><g (click)="a()"><text [attr.y]="2">t</text></g></svg>\n', 'attr.y')).toContain('entity.other.attribute-name.tscl')
  expect(scopesOf('<svg><g (click)="a()"><text [attr.y]="2">t</text></g></svg>\n', 'click')).toContain('entity.other.attribute-name.tscl')
})

test('review: a ```tscl line inside another fence is code, not a new fence', async () => {
  const list = await markdown('```text\n```tscl\n<p></p>\n```\n\n# After\n')
  expect(list.find((t) => t.text === 'After')?.scopes).toContain('markup.heading')
})

test('review: a shorter or other-character fence line inside a tscl fence keeps it open', async () => {
  const list = await markdown('````tscl\n{{-- a\n```\n@if (x) { }\n--}}\n````\n')
  expect(list.find((t) => t.text.startsWith('@if') || t.text === 'if')?.scopes).toContain('comment.block.tscl')
  const tilde = await markdown('```tscl\n{{-- a\n~~~\n@if (x) { }\n--}}\n```\n')
  expect(tilde.find((t) => t.text.startsWith('@if') || t.text === 'if')?.scopes).toContain('comment.block.tscl')
})

test('review: bindings are scoped inside a Markdown tscl fence', async () => {
  const list = await markdown('```tscl\n<button [disabled]="!ok" (click)="save($event)">x</button>\n```\n', true)
  expect(list.find((t) => t.text === 'disabled')?.scopes).toContain('entity.other.attribute-name.tscl')
  expect(list.find((t) => t.text === 'save')?.scopes).toContain('meta.embedded.expression.tscl')
})

test('review: @else and @empty with the brace on the next line', () => {
  expect(scopesOf('@if (a) {\n  <p></p>\n} @else\n{\n  <p></p>\n}\n', 'else')).toContain('keyword.control')
  expect(scopesOf('@for (x of xs; track x) {\n  <p></p>\n} @empty\n{\n  <p></p>\n}\n', 'empty')).toContain('keyword.control')
})

test('review: verbatim in a quoted value is not the attribute', () => {
  expect(scopesOf('<div title="a verbatim b">{{ x }}</div>\n', 'x')).toContain('meta.embedded.expression.tscl')
})

test('review: a void or self-closing verbatim element has no body', () => {
  expect(scopesOf('<input verbatim>\n<p>{{ y }}</p>\n', 'y')).toContain('meta.embedded.expression.tscl')
  expect(scopesOf('<pre verbatim />\n<p>{{ y }}</p>\n', 'y')).toContain('meta.embedded.expression.tscl')
})

test('review: a verbatim element in a Markdown fence keeps its lines as text', async () => {
  const list = await markdown('```tscl\n<pre verbatim>\nplain\n@if (x) { hi }\n</pre>\n```\n')
  for (const word of ['plain', '@if (x) { hi }']) expect(list.find((t) => t.text === word)?.scopes ?? word).not.toContain('meta.tag')
})

test('review: verbatim inside <svg> keeps its content as text', () => {
  const list = tokens('<svg><text verbatim>{{ x }}</text></svg>\n')
  expect(list.filter((t) => t.scopes.includes('meta.embedded.expression.tscl'))).toEqual([])
})

test('@attrs: the directive, and its type as TypeScript', () => {
  const src = '@attrs HTMLInputElement & { subs: number }\n<div [...]="$attrs"></div>\n'
  expect(scopesOf(src, 'attrs')).toContain('storage.type.tscl')
  expect(scopesOf(src, 'HTMLInputElement')).toContain('entity.name.type')
  expect(scopesOf('@attrs\n<p></p>\n', 'attrs')).toContain('storage.type.tscl')
})

test('@attrs is not the directive in text with HTML in it (#1886 review), but its generic type still is', () => {
  const text = '<p>\n@attrs <strong>Hello</strong>\n</p>\n'
  expect(scopesOf(text, 'strong')).not.toContain('entity.name.type')
  expect(scopesOf(text, 'strong')).toMatch(/entity\.name\.tag/)
  expect(scopesOf('@attrs Field<"x">\n<p></p>\n', 'attrs')).toContain('storage.type.tscl')
})

test('#1918: @input name?: Type (optional without a default) is a directive, its type a type', () => {
  const src = '@input count?: number\n<p>{{ count }}</p>\n'
  expect(scopesOf(src, 'input')).toContain('storage.type.tscl')
  expect(scopesOf(src, 'count')).toContain('variable.parameter.tscl')
  expect(scopesOf(src, 'number')).toContain('support.type.primitive')
})

test('#2019: a byte order mark before the first line\'s directive: still a directive', () => {
  expect(scopesOf('\uFEFF@input title: string\n<p>{{ title }}</p>\n', 'input')).toContain('storage.type.tscl')
})

test('#2065: @extends input is a directive, as @layout none and @attrs are', () => {
  expect(scopesOf('@extends input\n<input />\n', 'extends')).toContain('storage.type.tscl')
})

// #2047: a <style> or <script> in a Markdown page keeps its text: CSS and scripts read no entities.
import { expect, test } from 'vitest'
import { compile } from 'clarusjs/compiler'
import markdown from '../src/index.ts'

const toTscl = (layout: string | false) => (code: string) => markdown({ layout }).toTscl(code, '/app/src/pages/x.md', { route: '/x', root: '/app', addDependency: () => {} })
const html = (tscl: string) => compile(tscl, { file: 'pages/x.tscl', target: 'server', clientUrl: '/x.js' })

for (const layout of [false, '/src/layouts/docs.tscl'] as const) {
  test(`#2047 a <style> in Markdown keeps its @ rules and its {{ (layout: ${layout})`, () => {
    const out = toTscl(layout)('# T\n\n<style>\n@media (min-width: 600px) { .wide { display: block } }\n.q::before { content: "{{" }\n</style>\n\nText {{ not a hole }} @if\n')
    expect(out).toContain('@media (min-width: 600px)')
    expect(out).toContain('content: "{\\{"') // the same string in CSS, and no hole
    expect(out).toContain('Text &#123;&#123; not a hole }} &#64;if') // outside it, as before
    if (layout === false) expect(html(out).css).toContain('@media (min-width: 600px)')
  })

  test(`#2047 review: a style's {{{ and @if in its strings stay CSS, not template syntax (layout: ${layout})`, () => {
    const out = toTscl(layout)('<style>\n.q::before { content: "{{{ @if (false) {yes} @for (x of y) {}" }\n</style>\n\nText\n')
    expect(out).toContain('content: "{\\{\\{ \\40 if (false) {yes} \\40 for (x of y) {}"') // the same string in CSS
    const server = html(out)
    const css = layout === false ? server.css : server.code
    expect(css).toContain('\\40 if (false) {yes}')
  })

  test(`#2047 a <script> in Markdown runs as written, @ and {{ kept, where it stands (layout: ${layout})`, () => {
    const out = toTscl(layout)('Text\n\n<script>\nconsole.log("mail me: a@b.example", {{a: 1}}["a"])\n</script>\n\n<script type="module" defer>import("x@1")</script>\n')
    expect(out).toContain('<script inline>\nconsole.log("mail me: a@b.example", {{a: 1}}["a"])\n</script>')
    expect(out).toContain('<script inline type="module" defer>import("x@1")</script>')
    const server = html(out)
    expect(server.code).toContain('a@b.example')
    expect(server.code).not.toContain('__cl_attach') // not the page's island script: nothing ships for it
  })
}

test('#2047 JSON-LD in Markdown stays static JSON: {{ inside its strings is written {\\u007b; an inline script stays inline', () => {
  const out = toTscl(false)('<script type="application/ld+json">{"name": "a@b {{x}}"}</script>\n\n<script inline>go()</script>\n')
  expect(out).toContain('<script type="application/ld+json">{"name": "a@b {\\u007bx}}"}</script>')
  expect(out).toContain('<script inline>go()</script>')
  expect(() => html(out)).not.toThrow()
})

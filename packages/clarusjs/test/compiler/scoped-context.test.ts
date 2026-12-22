// #826·3: a <style scoped> rule that starts outside the component (html, body, :root, :global()) matches nothing in
// its @scope; the compiler warns and names a form that works (.t:is(html.dark *), proven in Chromium).
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const warnings = (css: string, template = '<div class="t"><p class="card">x</p></div>\n') =>
  compile(`${template}<style scoped>${css}</style>\n`, { file: 'x.tscl', target: 'client' }).warnings.map((w) => w.message)

test('#826·3: html, body or :root before a combinator warns, located, with the selector that works', () => {
  expect(warnings('\nhtml.dark .t { color: red }')).toEqual([expect.stringMatching(/^x\.tscl:3:1 "html\.dark \.t" in <style scoped> matches nothing: .*html\.dark is outside the component.*Write \.t:is\(html\.dark \*\)/)])
  expect(warnings(':root[data-theme=dark] .card > p { color: red }')).toEqual([expect.stringContaining('Write .card:is(:root[data-theme=dark] *) > p')])
  expect(warnings('body > .t { color: red }')).toEqual([expect.stringContaining('Write .t:is(body > *)')])
  expect(warnings('.a, HTML.dark .t::before { color: red }')).toEqual([expect.stringMatching(/^x\.tscl:2:19 .*Write \.t:is\(HTML\.dark \*\)::before/)])
  expect(warnings('@media (min-width: 1px) { html .t { color: red } }')).toEqual([expect.stringContaining('Write .t:is(html *)')])
})

test('#826·3: a lone html, body or :root rule warns and points to :scope or a global block', () => {
  expect(warnings(':root { --x: 1 }')).toEqual([expect.stringMatching(/":root" in <style scoped> matches nothing.*:scope.*<style global>/)])
})

test('#826·3: :global() is dropped by the browser: warns, with the :is() form when it starts the selector', () => {
  expect(warnings(':global(.dark) .t { color: red }')).toEqual([expect.stringMatching(/:global\(\) isn't supported.*Write \.t:is\(\.dark \*\)/)])
  expect(warnings('.t :global(.x) { color: red }')).toEqual([expect.stringMatching(/:global\(\) isn't supported.*<style global>/)])
})

test('#826·3: no warning for contexts that can be the component or inside it, or a selector that says where it starts', () => {
  for (const css of [
    '.dark .t { color: red }', // the root may carry the class (its own or a parent's)
    '[data-theme=dark] .card { color: red }',
    'html.dark :scope .t { color: red }',
    '.t:is(html.dark *) { color: red }',
    '.t { html.dark & { color: red } }', // nesting: & is the scoped rule
    'html-card .t { color: red }', // a custom element
    '> html .t { color: red }',
  ]) expect(warnings(css), css).toEqual([])
  expect(compile('<div class="t"></div>\n<style>html.dark .t { color: red }</style>\n', { file: 'x.tscl', target: 'client' }).warnings).toEqual([])
  // A top-level <body> is the component's root
  expect(warnings('body.x .t { color: red }', '<body class="x"><p class="t">x</p></body>\n')).toEqual([])
})

test('#826·3: the warning doesn\'t change the CSS', () => {
  const css = compile('<div class="t"></div>\n<style scoped>html.dark .t { color: red }</style>\n', { file: 'x.tscl', target: 'server', scope: 'x-1' }).css
  expect(css).toContain('html.dark:where(:scope, :scope *) .t { color: red }')
})

// #1736: <html> never gets the scope class (it's the document, not the component's markup), so a full-document
// layout's <style scoped> matches nothing at all.
test('#1736: <style scoped> in a component whose top-level element is <html> warns once, located, suggesting <style global>', () => {
  const doc = '<html>\n<head><title>t</title></head>\n<body><main class="t"><slot /></main></body>\n</html>\n'
  expect(compile(`${doc}<style scoped>.t { color: red }</style>\n<style scoped>main { margin: 0 }</style>\n`, { file: 'x.tscl', target: 'client' }).warnings.map((w) => w.message))
    .toEqual([expect.stringMatching(/^x\.tscl:5:1 <style scoped> matches nothing here: .*<html>.*<style global>/)])
  expect(compile(`${doc}<style global>.t { color: red }</style>\n`, { file: 'x.tscl', target: 'client' }).warnings).toEqual([])
  expect(warnings('.t { color: red }', '<body><main class="t"><slot /></main></body>\n')).toEqual([])
  expect(warnings('.t { color: red }')).toEqual([])
})

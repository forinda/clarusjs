// #2120 P1: views in another template language, rendered by an engine module (EJS, Handlebars…) given the template's
// text, the data and a load() for the other templates it includes.
import { afterEach, expect, test } from 'vitest'
import { engineViews, registerViews, render, type EngineRender } from '../../src/server/views.ts'

afterEach(() => { delete (globalThis as { __clViewApps?: unknown }).__clViewApps })

// a tiny engine: <%= x %> escaped, <%- include('file') %> another template, as EJS spells them
const tiny: EngineRender = (template, data, { load, file }) => template
  .replace(/<%- include\('([^']+)'\) %>/g, (_, path: string) => load(path) ?? `[no ${path} from ${file}]`)
  .replace(/<%= (\w+) %>/g, (_, k: string) => String(data[k]).replace(/</g, '&lt;'))

test('render() renders an engine view by its name, with the data given', async () => {
  registerViews(engineViews({ '/src/emails/welcome.ejs': '<p>Hi <%= name %></p>' }, tiny))
  expect(await render('emails/welcome', { name: '<Ada>' })).toBe('<p>Hi &lt;Ada></p>')
})

test('load() reads another template by a path relative to the one rendering, or from the root', async () => {
  registerViews(engineViews({
    '/src/emails/welcome.ejs': "<%- include('./parts/footer.ejs') %>|<%- include('/src/emails/parts/footer.ejs') %>|<%- include('../shared/sig.ejs') %>|<%- include('nope.ejs') %>",
    '/src/emails/parts/footer.ejs': 'footer',
    '/src/shared/sig.ejs': 'sig',
  }, tiny))
  expect(await render('emails/welcome', {})).toBe('footer|footer|sig|[no nope.ejs from /src/emails/welcome.ejs]')
})

test('load() finds a template without its extension too, and never leaves the templates given', async () => {
  registerViews(engineViews({ '/src/emails/a.ejs': "<%- include('b') %><%- include('../../../etc/passwd') %>", '/src/emails/b.ejs': 'B' }, tiny))
  expect(await render('emails/a', {})).toBe('B[no ../../../etc/passwd from /src/emails/a.ejs]')
})

test('an async engine is awaited', async () => {
  registerViews(engineViews({ '/src/x.hbs': 'x' }, async (t) => `${t}!`))
  expect(await render('x', {})).toBe('x!')
})

test('two views with one name (a .tscl and a template) are an error naming both files', () => {
  expect(() => registerViews({ '/src/emails/welcome.tscl': async () => ({ render: () => '' }), ...engineViews({ '/src/emails/welcome.ejs': '' }, tiny) }))
    .toThrow('clarusjs: two views are named "emails/welcome": /src/emails/welcome.tscl and /src/emails/welcome.ejs. Rename one')
})

test('load(path, from) resolves from another template: a nested include, which an engine reads from its own file', async () => {
  let nested: string | undefined
  registerViews(engineViews({ '/src/emails/a.ejs': 'a', '/src/emails/parts/b.ejs': 'b', '/src/emails/parts/c.ejs': 'c' }, (_t, _d, { load }) => {
    nested = load('./c.ejs', '/src/emails/parts/b.ejs')
    return load('./parts/b.ejs') ?? ''
  }))
  expect(await render('emails/a', {})).toBe('b')
  expect(nested).toBe('c')
})

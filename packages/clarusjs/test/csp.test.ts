// #898: the csp option. A Content-Security-Policy for the built site in _headers, with every inline <script> and
// <style> in the built pages allowed by its hash: no 'unsafe-inline' for scripts or style elements.
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import { inlineHashes } from '../src/vite/csp.ts'
import { parseHeaders, headersFor } from '../src/vite/headers.ts'
import clarusjs from '../src/vite/plugin.ts'

const sha = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`

test('inlineHashes: executable inline scripts and inline styles; not external, data or commented-out ones', () => {
  const html = '<head><script>a()</script><script type="module">b()</script><script src="/x.js"></script>' +
    '<script type="application/json">{"c":1}</script><script type="application/ld+json">{}</script>' +
    '<!-- <script>gone()</script> --><style>p{color:red}</style></head>'
  expect(inlineHashes(html)).toEqual({ script: [sha('a()'), sha('b()')], style: [sha('p{color:red}')] })
})

test('#898 review: a "<!--" in a script, a > in a quoted attribute, CRLF, and import maps', () => {
  const html = '<script>const a = "<!--"</script><p>x</p><script>b()</script>' +
    '<script data-note="a>b">go()</script><script>one()\r\ntwo()</script>' +
    '<script type="importmap">{"imports":{}}</script><script type="speculationrules">{}</script>'
  expect(inlineHashes(html).script).toEqual([sha('const a = "<!--"'), sha('b()'), sha('go()'), sha('one()\ntwo()'), sha('{"imports":{}}'), sha('{}')])
})

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-csp-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

test('csp: the built site sends one policy, allowing the pages\' inline scripts and the island style by hash', async () => {
  const root = site({
    'src/pages/index.tscl': '<html><head><title>Home</title><script inline>document.documentElement.dataset.theme = "dark"</script></head><body><h1>Home</h1></body></html>',
    'src/pages/about.tscl': '<script>let n = state(0)</script><button (click)="n++">{{ n }}</button>',
  })
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ csp: { directives: { 'img-src': ["'self'", 'https://img.example'] } } })] })).buildApp()
  const rules = parseHeaders(readFileSync(resolve(root, 'dist/client/_headers'), 'utf8'))
  const policy = headersFor(rules, '/about/').get('content-security-policy')!
  const directive = (name: string) => policy.split('; ').find((d) => d.startsWith(`${name} `))
  expect(directive('script-src')).toBe(`script-src 'self' ${sha('document.documentElement.dataset.theme = "dark"')}`)
  expect(directive('style-src')).toBe(`style-src 'self' ${sha('cl-island{display:contents}')}`)
  expect(directive('style-src-attr')).toBe("style-src-attr 'unsafe-inline'")
  expect(directive('img-src')).toBe("img-src 'self' https://img.example") // replaced by the site's
  expect(directive('object-src')).toBe("object-src 'none'")
  expect(policy).not.toContain("script-src 'self' 'unsafe-inline'")
}, 120_000)

test('csp: report only; a directive value that would split the header is refused', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ csp: { reportOnly: true } })] })).buildApp()
  const rules = parseHeaders(readFileSync(resolve(root, 'dist/client/_headers'), 'utf8'))
  expect(headersFor(rules, '/').get('content-security-policy-report-only')).toContain("default-src 'self'")
  expect(headersFor(rules, '/').has('content-security-policy')).toBe(false)
  const bad = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await expect((await createBuilder({ root: bad, configFile: false, logLevel: 'silent', plugins: [clarusjs({ csp: { directives: { 'img-src': ["'self'; script-src *"] } } })] })).buildApp()).rejects.toThrow(/csp/)
}, 120_000)

// The built server (bin/clarusjs-ls.js) over LSP, as an editor drives it.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { PublishDiagnosticsNotification } from '@volar/language-server/node.js'
import { startLanguageServer, type LanguageServerHandle } from '@volar/test-utils'
import { URI } from 'vscode-uri'
import { afterAll, beforeAll, expect, test } from 'vitest'

const BIN = resolve(import.meta.dirname, '../bin/clarusjs-ls.js')
let server: LanguageServerHandle
let root: string
const published = new Map<string, string[]>()

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'cl-ls-e2e-'))
  mkdirSync(resolve(root, 'src'), { recursive: true })
  writeFileSync(resolve(root, 'package.json'), '{"name":"app"}')
  server = startLanguageServer(BIN, root)
  server.connection.onNotification(PublishDiagnosticsNotification.type, (p) => void published.set(p.uri, p.diagnostics.map((d) => d.message)))
  await server.initialize(URI.file(root).toString(), { trusted: false }, {})
}, 60_000)
afterAll(() => server?.connection.dispose())

test('a broken template gets the compiler\'s error; HTML completion works through the HTML view', async () => {
  const broken = await server.openUntitledDocument('tscl', '<form [engine]="f"></form>\n')
  const diagnostics = await server.sendDocumentDiagnosticRequest(broken.uri)
  const messages = 'items' in diagnostics ? diagnostics.items.map((d) => d.message) : []
  expect(messages.join('\n')).toMatch(/\[engine\] needs a <script>/)
  const typing = await server.openUntitledDocument('tscl', '<p>{{ x }}</p>\n<di')
  const completion = await server.sendCompletionRequest(typing.uri, { line: 1, character: 3 })
  expect(completion?.items.map((i) => i.label)).toContain('div')
}, 60_000)

test('binding forms come through the HTML service: <button [dis…', async () => {
  const doc = await server.openUntitledDocument('tscl', '<button ')
  const completion = await server.sendCompletionRequest(doc.uri, { line: 0, character: 8 })
  expect(completion?.items.map((i) => i.label)).toEqual(expect.arrayContaining(['[disabled]', '(click)']))
}, 60_000)

test('ARIA values over LSP: role="… offers ARIA 1.3\'s roles, each once', async () => {
  const doc = await server.openUntitledDocument('tscl', '<div role=""></div>')
  const labels = (await server.sendCompletionRequest(doc.uri, { line: 0, character: 11 }))?.items.map((i) => i.label) ?? []
  expect(labels).toEqual(expect.arrayContaining(['button', 'generic', 'paragraph']))
  expect(labels.filter((l) => l === 'button')).toHaveLength(1)
}, 60_000)

test('semantic tokens over LSP: the template syntax is coloured', async () => {
  const doc = await server.openUntitledDocument('tscl', '@if (ok) {<p>{{ x }}</p>}\n')
  const tokens = await server.sendSemanticTokensRequest(doc.uri)
  expect(tokens?.data.length).toBeGreaterThanOrEqual(3 * 5) // @if, {{, }}: five numbers each
}, 60_000)

test('#1765 / #1766 semantic tokens over LSP: a script-imported tag and a kebab-case tag are coloured as components', async () => {
  const path = resolve(root, 'src/tokens.tscl')
  const text = "<script lang=\"ts\">\n  import InfoCard from './info-card.tscl'\n</script>\n<InfoCard />\n<info-card />\n"
  writeFileSync(path, text)
  const doc = await server.openTextDocument(path, 'tscl')
  const data = (await server.sendSemanticTokensRequest(doc.uri))?.data ?? []
  const at: string[] = []
  for (let i = 0, line = 0, char = 0; i < data.length; i += 5) {
    line += data[i]!
    char = data[i] === 0 ? char + data[i + 1]! : data[i + 1]!
    at.push(`${line}:${char}:${data[i + 2]}`)
  }
  expect(at).toEqual(expect.arrayContaining(['3:1:8', '4:1:9']))
}, 60_000)

test('#879: folding over LSP: template blocks and comments, and the HTML service\'s tags', async () => {
  const doc = await server.openUntitledDocument('tscl', '{{-- one\n  two --}}\n@if (ok) {\n  <ul>\n    <li>a</li>\n  </ul>\n}\n')
  const ranges = (await server.sendFoldingRangesRequest(doc.uri)) ?? []
  const has = (startLine: number, endLine: number) => ranges.some((r) => r.startLine === startLine && r.endLine === endLine)
  expect(has(0, 1)).toBe(true) // the comment
  expect(has(2, 5)).toBe(true) // @if, to the line before its brace
  expect(ranges.some((r) => r.startLine === 3)).toBe(true) // <ul>, from the HTML service
}, 60_000)

test('#878 P2, #879·1: a component tag completes over LSP, with the HTML elements, and its props after it', async () => {
  const app = mkdtempSync(resolve(tmpdir(), 'cl-ls-tags-'))
  mkdirSync(resolve(app, 'src/components'), { recursive: true })
  mkdirSync(resolve(app, 'src/pages'), { recursive: true })
  writeFileSync(resolve(app, 'package.json'), '{"name":"app"}')
  writeFileSync(resolve(app, 'src/components/user-card.tscl'), '<script lang="ts">\n  const { name } = defProps<{ name: string }>()\n</script>\n\n<p>{{ name }}</p>\n')
  const tags = resolve(app, 'src/pages/tags.tscl')
  writeFileSync(tags, '<p>x</p>\n<us')
  const props = resolve(app, 'src/pages/props.tscl')
  writeFileSync(props, '<user-card ')
  // Blanked in the HTML view: an import path and a block keyword are answered on the .tscl's own view (#1884 review).
  const imp = resolve(app, 'src/pages/imp.tscl')
  writeFileSync(imp, "@import card from '../components/'\n<p>x</p>\n@i")
  const own = startLanguageServer(BIN, app)
  try {
    await own.initialize(URI.file(app).toString(), { trusted: false }, {})
    const labels = (await own.sendCompletionRequest((await own.openTextDocument(tags, 'tscl')).uri, { line: 1, character: 3 }))?.items.map((i) => i.label) ?? []
    expect(labels.filter((l) => l === 'user-card')).toHaveLength(1)
    expect(labels).toContain('ul')
    const attrs = (await own.sendCompletionRequest((await own.openTextDocument(props, 'tscl')).uri, { line: 0, character: 11 }))?.items.map((i) => i.label) ?? []
    expect(attrs.filter((l) => l === '[name]')).toHaveLength(1)
    const impUri = (await own.openTextDocument(imp, 'tscl')).uri
    const paths = (await own.sendCompletionRequest(impUri, { line: 0, character: 33 }))?.items.map((i) => i.label) ?? []
    expect(paths.filter((l) => l === '../components/user-card.tscl')).toHaveLength(1)
    const blocks = (await own.sendCompletionRequest(impUri, { line: 2, character: 2 }))?.items.map((i) => i.label) ?? []
    expect(blocks.filter((l) => l === '@if')).toHaveLength(1)
  } finally { own.connection.dispose() }
}, 60_000)

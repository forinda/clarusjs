// #2062: moves the editor reports through workspace/willRenameFiles, to the built server (bin/clarusjs-ls.js).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { startLanguageServer, type LanguageServerHandle } from '@volar/test-utils'
import { URI } from 'vscode-uri'
import { afterAll, beforeAll, expect, test } from 'vitest'

const BIN = resolve(import.meta.dirname, '../bin/clarusjs-ls.js')
let server: LanguageServerHandle
let root: string
const files: Record<string, string> = {
  'package.json': '{"name":"app"}',
  'src/components/card.tscl': '<i></i>\n',
  'src/pages/index.tscl': "@import card from '../components/card.tscl'\n<card />\n",
  'src/pages/guide.md': "---\ntitle: G\n---\n@import card from '../components/card.tscl'\n\n<card />\n",
}
const uri = (p: string) => URI.file(resolve(root, p)).toString()

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'cl-ls-probe-mv-'))
  for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(resolve(root, p)), { recursive: true }); writeFileSync(resolve(root, p), t) }
  server = startLanguageServer(BIN, root)
  await server.initialize(URI.file(root).toString(), { trusted: false }, {})
  await new Promise((r) => setTimeout(r, 1500)) // the folder is indexed after initialized
}, 60_000)
afterAll(() => server?.connection.dispose())

const willRename = (from: string, to: string) =>
  server.connection.sendRequest('workspace/willRenameFiles', { files: [{ oldUri: uri(from), newUri: uri(to) }] }) as Promise<{ changes?: Record<string, unknown[]> } | null>

test('sanity: moving a .tscl file rewrites its importers', async () => {
  const edit = await willRename('src/components/card.tscl', 'src/ui/card.tscl')
  expect(Object.keys(edit?.changes ?? {})).toContain(uri('src/pages/index.tscl'))
}, 60_000)

test('#2062: moving a folder of components rewrites the imports into it', async () => {
  const edit = await willRename('src/components', 'src/ui')
  expect(Object.keys(edit?.changes ?? {})).toEqual(expect.arrayContaining([uri('src/pages/index.tscl'), uri('src/pages/guide.md')]))
}, 60_000)

test('#2062: moving a Markdown page rewrites its own relative @import', async () => {
  const edit = await willRename('src/pages/guide.md', 'src/pages/docs/guide.md')
  expect(Object.keys(edit?.changes ?? {})).toContain(uri('src/pages/guide.md'))
}, 60_000)

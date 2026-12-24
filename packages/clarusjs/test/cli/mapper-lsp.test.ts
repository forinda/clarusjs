// The content mapper as an editor uses it: TypeScript 7.1's language server (`tsc --lsp --stdio`, what Microsoft's
// TypeScript 7 extension starts) with `contentMappers` in tsconfig.json, over LSP. A <script> and a <script lang="ts">
// component each get type errors, hover (type and doc) on a variable in the script and in the template, and semantic
// tokens that colour variables, functions and parameters. mapper.test.ts covers `tsc` on the command line, hover.test.ts
// the hover texts through TypeScript 6's API; this is the path VS Code takes.
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, expect, test } from 'vitest'

const pkg = resolve(import.meta.dirname, '../..')
const tsc = resolve(pkg, 'node_modules/typescript-beta/bin/tsc')
const cli = resolve(pkg, 'src/cli/index.ts')

const files = {
  'src/js.tscl': `<script>
/** How many times it was clicked. */
let count = state(0)
const label = 'Clicks'
function bump(by) { count += by }
</script>
<button (click)="bump(1)">{{ label }}: {{ count }}</button>
<p>{{ label.nope }}</p>
`,
  'src/ts.tscl': `<script lang="ts">
interface Item { name: string; qty: number }
/** The cart's rows. */
const items: Item[] = [{ name: 'a', qty: 1 }]
let total = state<number>(0)
const wrong: number = 'x'
function add(item: Item) { total += item.qty }
</script>
<button (click)="add(items[0]!)">{{ total }} {{ wrong }}</button>
@for (item of items; track item.name) {<p>{{ item.name }} {{ item.qtty }}</p>}
`,
  // A component's API declared in the script form: the declarations hover like any variable.
  'src/card.tscl': `<script lang="ts">
const props = defProps<{
  /** The card's heading. */
  title: string
}>()
const emit = defEvents<{
  /** Sent when it's closed. */
  close: number
}>()
</script>
<h2 (click)="emit('close', 1)">{{ props.title }}</h2>
`,
  'src/chip.tscl': `<script lang="ts">
const { label, size = 'sm' } = defProps<{
  /** What the chip says. */
  label: string
  size?: 'sm' | 'lg'
}>()
</script>
<span [class]="size">{{ label }}</span>
`,
}

type Message = { id?: number; method?: string; params?: any; result?: any; error?: any }
let root: string
let server: ChildProcess
let legend: string[] = []
const pending = new Map<number, (m: Message) => void>()
let next = 0

function send(m: Message) {
  const body = JSON.stringify({ jsonrpc: '2.0', ...m })
  server.stdin!.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
}
const request = (method: string, params: unknown) => new Promise<Message>((done) => { const id = ++next; pending.set(id, done); send({ id, method, params }) })
const uri = (file: string) => pathToFileURL(resolve(root, file)).href
/** The LSP position of the `n`th `needle` in `file`. */
function at(file: keyof typeof files, needle: string, n = 0) {
  let offset = -1
  for (let i = 0; i <= n; i++) offset = files[file].indexOf(needle, offset + 1)
  if (offset < 0) throw new Error(`no ${needle} in ${file}`)
  const before = files[file].slice(0, offset).split('\n')
  return { line: before.length - 1, character: before.at(-1)!.length }
}
async function hover(file: keyof typeof files, needle: string, n = 0): Promise<string> {
  const { result } = await request('textDocument/hover', { textDocument: { uri: uri(file) }, position: at(file, needle, n) })
  const contents = result?.contents
  // plaintext: the type, then the doc comment (TypeScript 7.1 joins them without a separator)
  return (typeof contents === 'string' ? contents : contents?.value ?? '').replace(/\s+/g, ' ').trim()
}
async function errors(file: keyof typeof files): Promise<string[]> {
  const { result } = await request('textDocument/diagnostic', { textDocument: { uri: uri(file) } })
  return (result?.items ?? []).filter((d: any) => d.severity === 1).map((d: any) => `${d.range.start.line + 1}:${d.range.start.character + 1} TS${d.code}`)
}
/** Semantic tokens as `text:type`, decoded from LSP's relative encoding. */
async function tokens(file: keyof typeof files): Promise<string[]> {
  const { result } = await request('textDocument/semanticTokens/full', { textDocument: { uri: uri(file) } })
  const data: number[] = result?.data ?? []
  const lines = files[file].split('\n')
  const out: string[] = []
  for (let i = 0, line = 0, char = 0; i < data.length; i += 5) {
    line += data[i]!
    char = data[i] ? data[i + 1]! : char + data[i + 1]!
    out.push(`${lines[line]!.slice(char, char + data[i + 2]!)}:${legend[data[i + 3]!]}`)
  }
  return out
}

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'cl-mapper-lsp-'))
  mkdirSync(resolve(root, 'src'))
  for (const [name, text] of Object.entries(files)) writeFileSync(resolve(root, name), text)
  writeFileSync(resolve(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, module: 'esnext', moduleResolution: 'bundler', target: 'es2023', lib: ['es2023', 'dom'], types: [] },
    contentMappers: [{ package: 'clarusjs', extensions: ['.tscl'] }],
    include: ['src'],
  }))
  // A stand-in for the installed package, running the mapper from source.
  mkdirSync(resolve(root, 'node_modules/clarusjs'), { recursive: true })
  writeFileSync(resolve(root, 'node_modules/clarusjs/package.json'), JSON.stringify({ name: 'clarusjs', typescript: { contentMapper: { exec: [process.execPath, '--experimental-strip-types', cli, 'mapper'] } } }))

  server = spawn(process.execPath, [tsc, '--lsp', '--stdio'], { cwd: root, stdio: ['pipe', 'pipe', 'ignore'] })
  let buffer = Buffer.alloc(0)
  server.stdout!.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk])
    for (;;) {
      const head = buffer.indexOf('\r\n\r\n')
      if (head < 0) return
      const length = Number(/Content-Length: (\d+)/i.exec(buffer.subarray(0, head).toString())![1])
      if (buffer.length < head + 4 + length) return
      const message: Message = JSON.parse(buffer.subarray(head + 4, head + 4 + length).toString())
      buffer = buffer.subarray(head + 4 + length)
      if (message.id !== undefined && message.method) send({ id: message.id, result: message.method === 'workspace/configuration' ? message.params.items.map(() => null) : null })
      else if (message.id !== undefined) pending.get(message.id)?.(message)
    }
  })
  const init = await request('initialize', {
    processId: process.pid,
    rootUri: pathToFileURL(root).href,
    workspaceFolders: [{ uri: pathToFileURL(root).href, name: 'app' }],
    // what VS Code sends in a trusted workspace: the mapper is code, run only when allowed
    initializationOptions: { runExternalCode: true },
    capabilities: {
      workspace: { configuration: true },
      textDocument: {
        hover: { contentFormat: ['plaintext'] },
        diagnostic: {},
        semanticTokens: { requests: { full: true }, formats: ['relative'], tokenModifiers: [], tokenTypes: ['namespace', 'class', 'enum', 'interface', 'typeParameter', 'type', 'parameter', 'variable', 'enumMember', 'property', 'function', 'member'] },
      },
    },
  })
  legend = init.result.capabilities.semanticTokensProvider.legend.tokenTypes
  send({ method: 'initialized', params: {} })
  for (const [name, text] of Object.entries(files)) send({ method: 'textDocument/didOpen', params: { textDocument: { uri: uri(name), languageId: 'tscl', version: 1, text } } })
}, 60_000)
afterAll(() => { server?.kill() })

test('<script> (JavaScript): type errors in the template, hover with type and doc, variables coloured', async () => {
  expect(await errors('src/js.tscl')).toEqual(['8:13 TS2339']) // {{ label.nope }}
  expect(await hover('src/js.tscl', 'count')).toMatch(/^let count: number\s*How many times it was clicked\.$/) // declared, the signal's value
  expect(await hover('src/js.tscl', 'count', 2)).toMatch(/^let count: number\s*How many times it was clicked\.$/) // in {{ count }}
  expect(await hover('src/js.tscl', 'bump')).toBe('function bump(by: any): void') // a script is JavaScript: by is any
  expect(await hover('src/js.tscl', 'label', 1)).toBe('const label: "Clicks"')
  expect(await tokens('src/js.tscl')).toEqual(expect.arrayContaining(['count:variable', 'bump:function', 'by:parameter', 'label:variable']))
}, 60_000)

test('<script lang="ts">: errors in the script and the template, hover through interfaces and @for rows, types coloured', async () => {
  expect(await errors('src/ts.tscl')).toEqual([
    '6:7 TS2322', // const wrong: number = 'x'
    '10:67 TS2551', // {{ item.qtty }}: did you mean qty?
  ])
  expect(await hover('src/ts.tscl', 'items')).toMatch(/^const items: Item\[\]\s*The cart's rows\.$/)
  expect(await hover('src/ts.tscl', 'items', 1)).toMatch(/^const items: Item\[\]\s*The cart's rows\.$/) // in the (click) binding
  expect(await hover('src/ts.tscl', 'add')).toBe('function add(item: Item): void')
  expect(await hover('src/ts.tscl', 'item.name', 1)).toBe('const item: Item') // the @for row, in a hole
  expect(await tokens('src/ts.tscl')).toEqual(expect.arrayContaining(['Item:interface', 'qty:property', 'items:variable', 'add:function', 'item:parameter', 'total:variable']))
}, 60_000)

test('the script form\'s declarations hover: const props = defProps<T>(), destructured props, emit and its events', async () => {
  expect(await errors('src/card.tscl')).toEqual([])
  expect(await hover('src/card.tscl', 'props')).toMatch(/^const props: .*title: string/) // const props = …
  expect(await hover('src/card.tscl', 'emit')).toMatch(/^const emit: /)
  expect(await hover('src/card.tscl', 'close:')).toMatch(/close: number\s*Sent when it's closed\.$/) // the event's member
  expect(await hover('src/chip.tscl', 'label')).toMatch(/^const label: string\s*What the chip says\.$/) // { label, … }
  expect(await hover('src/chip.tscl', 'size')).toMatch(/^const size: ("sm" \| "lg"|"lg" \| "sm")$/)
  // As before: the type's members, and uses in the template
  expect(await hover('src/chip.tscl', 'label', 1)).toMatch(/label: string/)
  expect(await hover('src/card.tscl', 'props.title')).toMatch(/^const props: /)
}, 60_000)

// #1263: a build gives the fill of an island's row template its own module, and the page's <cl-island> names it in f.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-rowfill-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }

test('#1263: the row template\'s fill is built as its own module, named in the island\'s f; other fills are not', async () => {
  const root = site({
    'src/components/pick-list.tscl': `<script lang="ts">
  const props = defProps<{ items: string[] }>()
  let items = state(props.items)
</script>
<div>
  <ul>
    @for (item of items; track item) {
      <li><slot name="option" [option]="item">-</slot></li>
    }
  </ul>
  <button type="button" (click)="items = [...items, 'Grace']">Add</button>
</div>
`,
    'src/components/plain-list.tscl': `<script lang="ts">\n  const props = defProps<{ items: string[] }>()\n</script>\n<ul>\n  @for (item of props.items; track item) {\n    <li><slot name="row" [row]="item" /></li>\n  }\n</ul>\n`,
    'src/pages/index.tscl': `<main>
  <pick-list [items]="['Ada']">
    @slot('option', { option }) {<b class="FILL-MARK">{{ option }}</b>}
  </pick-list>
  <plain-list [items]="['x']">
    @slot('row', { row }) {<i class="PLAIN-MARK">{{ row }}</i>}
  </plain-list>
</main>
`,
  })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  const html = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  const f = /<cl-island c="pick-list"[^>]* f="([^"]+)"/.exec(html)?.[1]
  expect(f, html).toBeTruthy()
  const url = (JSON.parse(f!.replace(/&quot;/g, '"')) as { option: string }).option
  expect(url).toMatch(/^\/assets\/.+\.js$/)
  const fill = readFileSync(resolve(root, 'dist/client', url.slice(1)), 'utf8')
  expect(fill).toContain('FILL-MARK')
  expect(fill).not.toContain('PLAIN-MARK') // the plain list's fill renders on the server only
  expect(html).toContain('<li><!--[0--><!--[s--><b class="FILL-MARK">Ada</b><!--]s--><!--]--></li>')
}, 120_000)

test('#1263, vite dev: the page names the fill\'s ?fill= URL, and the dev server serves it as a module', async () => {
  const root = site({
    'src/components/pick-list.tscl': `<script lang="ts">\n  const props = defProps<{ items: string[] }>()\n  let items = state(props.items)\n</script>\n<ul>\n  @for (item of items; track item) {\n    <li><slot name="option" [option]="item" /></li>\n  }\n</ul>\n`,
    'src/pages/index.tscl': `<main>\n  <pick-list [items]="['Ada']">\n    @slot('option', { option }) {<b class="FILL-MARK">{{ option }}</b>}\n  </pick-list>\n</main>\n`,
  })
  const server = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true }, plugins: [clarusjs()] })
  try {
    const page = await server.ssrLoadModule('/src/pages/index.tscl')
    const html = await page.render({})
    expect(html).toContain('f="{&quot;option&quot;:&quot;/src/pages/index.tscl?fill=0&amp;import&quot;}"')
    const mod = await server.transformRequest('/src/pages/index.tscl?fill=0&import')
    expect(mod?.code).toContain('FILL-MARK')
    expect(mod?.code).toContain('export { __cl_render as render }')
  } finally { await server.close() }
}, 120_000)

// #1263: a client route renders the page in the browser: its island holds the fill there (rowFills' held flag), since
// the browser has no fill module to name.
test('#1263: on a client route, the browser\'s render of the island holds the page\'s fill', async () => {
  const root = site({
    'src/components/pick-list.tscl': `<script lang="ts">\n  const props = defProps<{ items: string[] }>()\n  let items = state(props.items)\n</script>\n<ul>\n  @for (item of items; track item) {\n    <li><slot name="option" [option]="item" /></li>\n  }\n</ul>\n`,
    'src/pages/app/index.tscl': `<main>\n  <pick-list [items]="['Ada']">\n    @slot('option', { option }) {<b class="FILL-MARK">{{ option }}</b>}\n  </pick-list>\n</main>\n`,
  })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/app/*': 'client' } })] })).buildApp()
  const assets = resolve(root, 'dist/client/assets')
  const js = readdirSync(assets, { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => readFileSync(resolve(assets, f), 'utf8'))
  const render = js.find((c) => c.includes('FILL-MARK') && /\[[`"']option[`"']\],\s*1\)/.test(c)) // minified: [`option`],1)
  expect(render, 'a browser module renders the page and holds its fill').toBeTruthy()
}, 120_000)

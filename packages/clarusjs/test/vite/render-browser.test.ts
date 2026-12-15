// #833 item 1: an island re-renders a child island in the browser with the child's ?render module (its server form).
// There `browser` is false, as on the server: the child's `if (browser) { … }` runs once, when the child attaches, not
// again on every parent update (its listeners leaked one per update).
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-render-browser-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const files = {
  'src/pages/index.tscl': '<script>\n  let c = state(0)\n</script>\n<button (click)="c++">+</button>\n<kid-item [label]="\'n\' + c" />\n',
  'src/components/kid-item.tscl': `@input label: string = ''
<script lang="ts">
  import { browser, onDispose } from 'clarusjs/runtime'
  let x = state(0)
  effect(() => { globalThis.kidEffect = 'kid-effect-run' })
  onDispose(() => { globalThis.kidDispose = 'kid-dispose-run' })
  if (browser) {
    const h = () => console.log('kid-ping-listener')
    window.addEventListener('ping', h)
    onDispose(() => window.removeEventListener('ping', h))
  }
</script>
<i (click)="x++">{{ label }}{{ x }}</i>
`,
}

test('build: the browser\'s copy of a child island\'s render function has browser false (its browser code is gone)', async () => {
  const root = site(files)
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  const assets = resolve(root, 'dist/client/assets')
  const js = readdirSync(assets, { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => readFileSync(resolve(assets, f), 'utf8')).join('\n')
  expect(js.match(/kid-ping-listener/g)).toHaveLength(1) // the island's attach; not its render too
  // #1484: the render's effect() and onDispose() do nothing there: its script's effects are the island's.
  expect(js.match(/kid-effect-run/g)).toHaveLength(1)
  expect(js.match(/kid-dispose-run/g)).toHaveLength(1)
}, 120_000)

test('dev: a ?render module reads browser as false; the island\'s own module and the server render read the real one', async () => {
  const root = site(files)
  const server = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true, hmr: false }, plugins: [clarusjs()] })
  try {
    const client = server.environments.client
    const render = (await client.transformRequest('/src/components/kid-item.tscl?render'))!.code
    const from = render.match(/import \{[^}]*\bbrowser\b[^}]*\} from "([^"]+)"/)![1]!
    const runtime = (await client.transformRequest(from.replace('/@id/__x00__', '\0')))!.code // as the dev server unwraps a browser request
    expect(runtime).toMatch(/export const browser = false/)
    expect(runtime).toMatch(/export const effect = \(\) => \(\) => \{\}/) // #1484
    expect(runtime).toMatch(/export const onDispose = \(\) => \{\}/)
    const own = (await client.transformRequest('/src/components/kid-item.tscl'))!.code
    expect(own).not.toMatch(/browser = false/)
    expect(own.match(/import \{[^}]*\bbrowser\b[^}]*\} from "([^"]+)"/)![1]).not.toBe(from)
  } finally {
    await server.close()
  }
}, 60_000)

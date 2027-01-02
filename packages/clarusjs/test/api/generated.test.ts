// #2191: the types clarusjs check (and dev, and the build) generates are what an app compiles against, so they're
// pinned like the entry points' declarations: one fixture project's .clarusjs/*.d.ts and $types, in
// test/api/generated-*.d.ts.txt. After a deliberate change:
//   UPDATE=1 pnpm --filter clarusjs exec vitest run test/api/generated.test.ts
// and review the diff. Being in test/api, they're in the release snapshot too (test/api/released/, #2192).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { check } from '../../src/cli/check.ts'
import { writeEnvTypes, writePluginTypes } from '../../src/vite/env.ts'

const update = process.env.UPDATE === '1'
const files: Record<string, string> = {
  'src/components/counter-box.tscl': '<script lang="ts">\n  const { step = 1, label } = defProps<{ step?: number; label: string }>()\n</script>\n<p>{{ label }} {{ step }}</p>\n',
  'src/pages/index.tscl': '<h1>Home</h1>\n',
  'src/pages/[id].tscl': '<script lang="ts">\n  const { id } = defProps<{ id: string }>()\n</script>\n<h1>{{ id }}</h1>\n',
  'src/pages/[id].load.ts': "import type { LoadContext } from './$types'\nexport function load({ params }: LoadContext) { return { id: params.id } }\n",
  'src/pages/files/[[...path]].tscl': '<p>files</p>\n',
  'src/pages/api/hi.ts': 'export function GET() { return Response.json({ ok: true }) }\n',
  'plugins/notes/server.ts': 'export {}\n',
}

test('the generated types match test/api/generated-*.d.ts.txt (UPDATE=1 to refresh)', () => {
  // The real path: on Windows the temp folder is an 8.3 short name (RUNNER~1), and plugins register real paths
  const root = realpathSync.native(mkdtempSync(resolve(tmpdir(), 'clarus-generated-')))
  for (const [file, text] of Object.entries(files)) { mkdirSync(dirname(resolve(root, file)), { recursive: true }); writeFileSync(resolve(root, file), text) }
  check({ root, typescript: resolve(import.meta.dirname, '../../node_modules/typescript') })
  writeEnvTypes(root, { server: ['DATABASE_URL'], browser: ['VITE_SITE'] }, { server: { SESSION_SECRET: true, LOG_LEVEL: false }, browser: { VITE_KEY: true, VITE_OPTIONAL: false } })
  writePluginTypes(root, [{ module: resolve(root, 'plugins/notes/server.ts') }, { module: 'clarusjs-db/server' }])
  const out = resolve(root, '.clarusjs')
  const generated = [
    ...readdirSync(out).filter((f) => f.endsWith('.d.ts')),
    ...readdirSync(resolve(out, 'types'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('$types.d.ts')).map((f) => `types/${f.replaceAll('\\', '/')}`),
  ].sort()
  const problems: string[] = []
  for (const file of generated) {
    const pin = resolve(import.meta.dirname, `generated-${file.replace(/\.d\.ts$/, '').replace(/[/$[\].]+/g, '-').replace(/-+$/, '')}.d.ts.txt`)
    const text = readFileSync(resolve(out, file), 'utf8')
    if (update) writeFileSync(pin, text)
    else if (!existsSync(pin)) problems.push(`${file}: no pin (UPDATE=1 writes it)`)
    else if (readFileSync(pin, 'utf8') !== text) problems.push(`${file}: differs from ${pin.split(/[\\/]/).pop()} (UPDATE=1 after a deliberate change)`)
  }
  expect(problems).toEqual([])
  expect(generated).toContain('routes.d.ts')
}, 60_000)

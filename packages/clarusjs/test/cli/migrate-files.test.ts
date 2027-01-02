// #2023: clarusjs migrate over files: a file that doesn't parse is noted and skipped, the rest still migrated; a missing
// path is a note, not an ENOENT stack.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve, sep } from 'node:path'
import { expect, test } from 'vitest'
import { migrateFiles } from '../../src/cli/migrate-files.ts'

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-migrate-files-'))
  for (const [file, text] of Object.entries(files)) { mkdirSync(dirname(resolve(root, file)), { recursive: true }); writeFileSync(resolve(root, file), text) }
  return root
}

test('#2023: a file with a syntax error is noted and skipped; the other files are still migrated', () => {
  const root = project({ 'src/a.tscl': '@input a: string\n<p>{{ a }}</p>\n', 'src/b.tscl': '@input b: string\n<p>{{ b </p>\n', 'src/c.tscl': '@input c: string\n<p>{{ c }}</p>\n' })
  let result: ReturnType<typeof migrateFiles> | undefined
  expect(() => { result = migrateFiles([resolve(root, 'src')], true, root) }).not.toThrow()
  expect(result!.changed.map((f) => f.split(sep).join('/'))).toEqual(['src/a.tscl', 'src/c.tscl']) // native separators
  expect(result!.notes.join('\n')).toMatch(/src[\\/]b\.tscl:2:4/)
  expect(readFileSync(resolve(root, 'src/c.tscl'), 'utf8')).toContain('defProps')
})

test('#2023: a path that does not exist is said in a message, not an ENOENT stack', () => {
  const root = project({ 'package.json': '{}' })
  expect(migrateFiles([resolve(root, 'src')], false, root).notes).toEqual(['src: no such file or folder'])
})

test('#2023 review: an error without a file name is noted with the file', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-migrate-'))
  mkdirSync(resolve(root, 'src'))
  writeFileSync(resolve(root, 'src/d.tscl'), '@input x: string\n<script>const n = ;</script>\n<p>{{ x }}</p>\n')
  const notes = migrateFiles([resolve(root, 'src')], false, root).notes
  expect(notes.join('\n')).toMatch(/^src[\\/]d\.tscl: .*\(not migrated\)$/m)
})

// #2243: what 0.38 changed without an error gets a note: a (group) folder left the URL, and titleTemplate now wraps a
// page's <cl-head> <title>
test('#2243: notes for a route group and a page title under titleTemplate', () => {
  const root = project({
    'vite.config.ts': "import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ head: { titleTemplate: '%s · Acme' } })] }\n",
    'src/pages/(marketing)/pricing.tscl': '<cl-head><title>Pricing</title></cl-head>\n<h1>Pricing</h1>\n',
    'src/pages/(marketing)/about.tscl': '<h1>About</h1>\n',
    'src/pages/plain.tscl': '<cl-head><title template="false">Plain</title></cl-head>\n<h1>Plain</h1>\n',
  })
  const notes = migrateFiles([resolve(root, 'src')], false, root).notes.map((n) => n.split(sep).join('/'))
  expect(notes).toEqual([
    'src/pages/(marketing): since 0.38 a (group) folder isn\'t part of the URL: its pages moved (/(marketing)/about is /about). Redirect the old addresses if they were linked',
    'src/pages/(marketing)/pricing.tscl: since 0.38 head.titleTemplate wraps a page\'s <cl-head> <title> too: write <title template="false"> to keep it as written',
  ])
})

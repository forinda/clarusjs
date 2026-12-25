// #897·5: what every published package ships, checked on the tarball itself (pnpm pack, the same files npm publish
// sends): no source maps, env files, tests or fixtures; no absolute paths from the machine that built it; no install
// scripts. Run by `pnpm test` (before CI builds, so it checks what's there) and again in CI after the packages build.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const root = resolve(import.meta.dirname, '..')
const packages = readdirSync(resolve(root, 'packages'))
  .map((dir) => resolve(root, 'packages', dir))
  .filter((dir) => { try { return !JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).private } catch { return false } })

/** Every file under `dir`, relative to it. */
const walk = (dir, at = '') => readdirSync(join(dir, at)).flatMap((name) => {
  const rel = at ? `${at}/${name}` : name
  return statSync(join(dir, rel)).isDirectory() ? walk(dir, rel) : [rel]
})

/** What's wrong with a packed package's files (`package/…` paths stripped), as messages. */
export function problems(files, read) {
  const out = []
  for (const file of files) {
    // create-plugin's templates are a new plugin's own files, tests included
    if (/^templates\//.test(file)) continue
    if (/\.map$/.test(file)) out.push(`${file}: a source map`)
    if (/(^|\/)\.env(\.|$)/.test(file)) out.push(`${file}: an env file`)
    if (/(^|\/)(test|tests|__tests__|fixtures)\//.test(file)) out.push(`${file}: a test or fixture`)
    if (/\.(js|mjs|cjs|ts|d\.ts|json|css|tscl|md|txt|html)$/.test(file) && /\/home\/[a-z]|\/Users\/[A-Za-z]|[A-Z]:\\\\Users\\\\/.test(read(file))) {
      out.push(`${file}: an absolute path from the build machine`)
    }
  }
  const scripts = JSON.parse(read('package.json')).scripts ?? {}
  for (const name of Object.keys(scripts)) if (/^(pre|post)?install$/.test(name)) out.push(`package.json: a ${name} script`)
  return out
}

test('problems() finds each kind of file a package must not ship', () => {
  const files = ['dist/a.js.map', '.env.local', 'test/a.test.ts', 'dist/b.js', 'templates/test/ok.test.ts', 'package.json']
  const read = (f) => (f === 'package.json' ? '{"scripts":{"postinstall":"x"}}' : f === 'dist/b.js' ? 'import "/home/me/x"' : '')
  assert.deepEqual(problems(files, read), [
    'dist/a.js.map: a source map', '.env.local: an env file', 'test/a.test.ts: a test or fixture',
    'dist/b.js: an absolute path from the build machine', 'package.json: a postinstall script',
  ])
})

for (const dir of packages) {
  const { name } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  test(`${name}: its tarball ships no maps, env files, tests, absolute paths or install scripts`, () => {
    const out = mkdtempSync(join(tmpdir(), 'cl-pack-'))
    try {
      const { filename } = JSON.parse(execFileSync('pnpm', ['pack', '--pack-destination', out, '--json'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
      execFileSync('tar', ['-xzf', filename, '-C', out], { cwd: out })
      const pkg = join(out, 'package')
      assert.deepEqual(problems(walk(pkg), (f) => readFileSync(join(pkg, f), 'utf8')), [])
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  })
}

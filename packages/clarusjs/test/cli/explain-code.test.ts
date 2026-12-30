// #2076: `clarusjs explain CL0004` prints the code's explanation from the package (offline), as `rustc --explain` does.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { explainCode } from '../../src/cli/explain-code.ts'

const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
const run = (...args: string[]) => spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'explain', ...args], { encoding: 'utf8' })

test('a code prints its page: title, what happened, why, the wrong and right examples, and its URL; no frontmatter', () => {
  const r = run('CL0004')
  expect(r.status, r.stderr).toBe(0)
  expect(r.stdout).toMatch(/^# CL0004: A script is JavaScript or TypeScript\n/)
  expect(r.stdout).toContain('## Wrong')
  expect(r.stdout).toContain('<script lang="js">')
  expect(r.stdout).toContain('## Right')
  expect(r.stdout).toContain('https://clarusjs.com/errors/CL0004')
  expect(r.stdout).not.toContain('since: ')
})

test('lower case works; CL4 is no code, and an unknown code fails, saying where the codes are listed', () => {
  expect(explainCode('cl0004').exitCode).toBe(0)
  expect(explainCode('CL4').exitCode).toBe(1)
  const unknown = run('CL9999')
  expect(unknown.status).toBe(1)
  expect(unknown.stderr).toContain('CL9999 is not a clarusjs error code')
  expect(unknown.stderr).toContain('https://clarusjs.com/errors')
})

test('--json gives the code, title, area, since, URL and the page', () => {
  const r = run('CL0019', '--json')
  const json = JSON.parse(r.stdout)
  expect(json).toMatchObject({ code: 'CL0019', title: "Something isn't closed", area: 'parse', url: 'https://clarusjs.com/errors/CL0019' })
  expect(json.since).toMatch(/^\d+\.\d+\.\d+$/)
  expect(json.text).toMatch(/^# CL0019/)
})

test('a route still explains the route', () => {
  expect(run('/about', '--root', resolve(import.meta.dirname, 'no-such-project')).stderr).toContain('run vite build first')
})

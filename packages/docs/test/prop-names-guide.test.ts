// The Inputs guide's prop names that aren't variable names (/guide/inputs, #1473, #1474): its example renders what it
// says and passes `clarusjs check`, used by a parent the way the guide shows.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compile } from 'clarusjs/compiler'
import { expect, test } from 'vitest'

const cli = resolve(import.meta.dirname, '../../clarusjs/src/cli/index.ts')
const guide = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/inputs.md'), 'utf8')
const section = guide.slice(guide.indexOf("## Names that aren't variable names"), guide.indexOf('## Documenting inputs'))
const badge = /```tscl \[tone-badge\.tscl\]\n([\s\S]*?)```/.exec(section)![1]!
const parent = /`(<tone-badge [^`]*\/>)`/.exec(section)![1]!

test('the example renders the props it reads as props.for and props[\'data-tone\']', async () => {
  const code = compile(badge, { file: 'badge.tscl', target: 'server', clientUrl: '/badge.js' }).code
  const { render } = await import(`data:text/javascript,${encodeURIComponent(code.replace(/'clarusjs\/runtime\/server'/g, JSON.stringify(import.meta.resolve('clarusjs/runtime/server'))))}`)
  const html = await render({ for: 'name' })
  expect(html).toContain('for="name"')
  expect(html).toContain('title="info"')
})

test('clarusjs check passes on the example and the parent that uses it', () => {
  const root = mkdtempSync(resolve(import.meta.dirname, '.prop-names-')) // in the repo: check finds TypeScript
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/tone-badge.tscl'), badge)
  writeFileSync(resolve(root, 'src/pages/index.tscl'), `@import toneBadge from '../tone-badge.tscl'\n${parent}\n`)
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', '--strict', root], { encoding: 'utf8' })
  rmSync(root, { recursive: true, force: true })
  expect(`${run.stdout}${run.stderr}`.trim()).toBe('No errors.')
}, 60_000)

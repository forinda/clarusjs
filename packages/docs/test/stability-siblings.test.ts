// #2196: 1.0's promise covers clarusjs itself. Every other published package stays 0.x on purpose: the stability page
// names each, and each README says so, so no one reads a sibling's exports as frozen.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const packages = resolve(import.meta.dirname, '../..')
const siblings = readdirSync(packages)
  .filter((d) => existsSync(resolve(packages, d, 'package.json')))
  .map((d) => ({ dir: d, pkg: JSON.parse(readFileSync(resolve(packages, d, 'package.json'), 'utf8')) as { name: string; private?: boolean } }))
  .filter(({ pkg }) => !pkg.private && pkg.name !== 'clarusjs')
const page = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/stability.md'), 'utf8')

test('the stability page names every other published package as 0.x', () => {
  const section = page.split(/^## Other packages/m)[1]?.split(/^## /m)[0] ?? ''
  expect(siblings.length).toBeGreaterThan(10)
  expect(siblings.map(({ pkg }) => pkg.name).filter((n) => !section.includes(`\`${n}\``))).toEqual([])
  expect(page).not.toMatch(/and of the content, theme and ui packages/)
})

test('each other published package\'s README says it is outside the 1.0 promise', () => {
  expect(siblings.filter(({ dir }) => !/outside clarusjs's 1\.0 promise/.test(readFileSync(resolve(packages, dir, 'README.md'), 'utf8'))).map(({ pkg }) => pkg.name)).toEqual([])
})

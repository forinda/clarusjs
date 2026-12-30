// #2076: the error codes' pages are the clarusjs package's errors/*.md (what `clarusjs explain CL…` prints), rendered
// at /errors/<code> from node_modules/clarusjs/errors (a page folder in vite.config.ts, #2087); the index lists each.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const codes = readdirSync(resolve(import.meta.dirname, '../node_modules/clarusjs/errors')).filter((f) => /^CL\d{4}\.md$/.test(f)).map((f) => f.slice(0, -3))

test('the index links every code', () => {
  expect(codes.length).toBeGreaterThan(0)
  const index = readFileSync(resolve(import.meta.dirname, '../src/pages/errors/index.md'), 'utf8')
  for (const code of codes) expect(index, code).toContain(`[${code}](/errors/${code})`)
})

test('the pages are read from the package, not copied', () => {
  expect(readdirSync(resolve(import.meta.dirname, '../src/pages/errors'))).toEqual(['index.md'])
  expect(readFileSync(resolve(import.meta.dirname, '../vite.config.ts'), 'utf8')).toContain("{ dir: 'node_modules/clarusjs/errors', prefix: '/errors' }")
})

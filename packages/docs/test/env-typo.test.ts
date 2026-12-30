// #2104: .clarusjs/env.d.ts adds the listed names to process.env and import.meta.env, whose index signatures stay
// (@types/node's `string | undefined`, vite/client's `any`), so the guide must not promise that a typo is an error.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const guide = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/environment-variables.md'), 'utf8')

test('the env guide does not say a typo in process.env or import.meta.env is a type error', () => {
  expect(guide).not.toMatch(/A typo is a type error/)
})

test('the env guide says what a misspelled name gives, and what catches it', () => {
  expect(guide).toMatch(/misspelled name is still allowed: `process\.env\.API_KYE` is `string \| undefined`/)
  expect(guide).toMatch(/`import\.meta\.env\.VITE_SERCH_URL` is `any`/)
  expect(guide).toMatch(/strictImportMetaEnv/)
  expect(guide).toMatch(/typed contract[^.]*misspelled|misspelled[^.]*typed contract/)
})

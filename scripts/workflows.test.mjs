// #897·6: every action a workflow runs is pinned to a commit SHA (a tag can be moved to other code), with the release
// it is in a comment, so Dependabot can still offer updates.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = resolve(import.meta.dirname, '../.github/workflows')

/** The `uses:` lines of a workflow that aren't pinned to a full commit SHA with a version comment. */
export function unpinned(yaml) {
  return [...yaml.matchAll(/^\s*-?\s*uses:\s*(\S+)(.*)$/gm)]
    .filter(([, ref, rest]) => !ref.startsWith('./') && !(/@[0-9a-f]{40}$/.test(ref) && /#\s*v\d/.test(rest)))
    .map(([, ref]) => ref)
}

test('unpinned() finds tags, short SHAs and SHAs without their version', () => {
  assert.deepEqual(unpinned(`steps:
  - uses: actions/checkout@v7
  - uses: a/b@3d3c42e
  - uses: a/c@${'a'.repeat(40)}
  - uses: a/d@${'b'.repeat(40)} # v1.2.3
  - uses: ./local`), ['actions/checkout@v7', 'a/b@3d3c42e', `a/c@${'a'.repeat(40)}`])
})

for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
  test(`${file}: every action is pinned to a commit SHA`, () => {
    assert.deepEqual(unpinned(readFileSync(resolve(dir, file), 'utf8')), [])
  })
}

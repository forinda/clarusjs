// styleEdits() (hmr.ts): what an edit changed, read from the source before and after. No dev server.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { styleEdits } from '../../src/vite/hmr.ts'

// A component compiled from `before`, then edited to `after`.
const edit = (before: string, after: string) => {
  const file = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-style-edits-')), 'x.tscl')
  const edits = styleEdits()
  edits.compiled(file, before)
  writeFileSync(file, after)
  return { entryChanged: () => edits.entryChanged(file), slotsChanged: () => edits.slotsChanged(file) }
}

test('an @import binding renamed changes the entry: the tag may now be another (automatic) component', () => {
  expect(edit("@import site-card from '../parts/other.tscl'\n<site-card />\n", "@import other-card from '../parts/other.tscl'\n<site-card />\n").entryChanged()).toBe(true)
})

test('a text edit leaves the entry alone', () => {
  expect(edit("@import site-card from '../parts/other.tscl'\n<site-card /><p>one</p>\n", "@import site-card from '../parts/other.tscl'\n<site-card /><p>two</p>\n").entryChanged()).toBe(false)
})

test("a slot moved into one of the layout's own fills changes its slots: it no longer exposes it (as layoutSlotsOf reads it)", () => {
  expect(edit("@slot('side') {<b>S</b>}\n<section><slot name=\"x\" /><slot /></section>\n", "@slot('side') {<b>S</b><slot name=\"x\" />}\n<section><slot /></section>\n").slotsChanged()).toBe(true)
})

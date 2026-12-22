// #852: each release page's meta description is its first highlight, as plain text, at most 160 characters.
import { expect, test } from 'vitest'
import { releases, summary } from '../src/releases.ts'

const r = (text: string) => ({ version: '9.9.9', groups: [{ title: 'Minor Changes', changes: [{ pr: '', url: '', text }] }] })

test('the first highlight, code ticks and links made plain', () => {
  expect(summary(r('`check` reports [#832](https://x.test/832) clashes.'))).toBe('check reports #832 clashes.')
})

test('a long highlight: its first sentence when that fits, else cut at a word with an ellipsis', () => {
  expect(summary(r(`Short first sentence. ${'word '.repeat(60)}`))).toBe('Short first sentence.')
  const cut = summary(r('word '.repeat(60)))
  expect(cut.length).toBeLessThanOrEqual(160)
  expect(cut).toMatch(/^word( word)*…$/)
})

test('no highlight: the fixed text', () => {
  expect(summary({ version: '0.1.0', groups: [] })).toBe('What changed in clarusjs 0.1.0.')
})

test('every release in the CHANGELOG gets a description of at most 160 characters', () => {
  expect(releases.length).toBeGreaterThan(0)
  expect(releases.map(summary).filter((d) => !d || d.length > 160)).toEqual([])
})

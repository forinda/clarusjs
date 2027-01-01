// #852: search engines cut a meta description past about 160 characters, and two pages with one title look like one
// page in results. Every Markdown page's frontmatter is held to both.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { parse } from 'yaml'

const root = resolve(import.meta.dirname, '../src/pages')
const pages = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.md'))
const broken: string[] = []
const meta = pages.map((file) => {
  // as the content pipeline reads it (packages/content/src/index.ts)
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(resolve(root, file), 'utf8'))?.[1]
  let data: { title?: string; description?: string } = {}
  // A page whose frontmatter doesn't parse is named, at its line, in the test below: not an error with no file that
  // stops this whole file from loading
  try { data = ((front && parse(front)) ?? {}) as typeof data } catch (err) {
    const line = ((err as { linePos?: { line: number }[] }).linePos?.[0]?.line ?? 1) + 1 // after the opening ---
    broken.push(`${file}:${line} ${String((err as Error).message).split('\n')[0]}`)
  }
  return { file, title: data.title, description: data.description }
})

test('every page\'s frontmatter parses as YAML', () => {
  expect(broken).toEqual([])
})

test('every page description is at most 160 characters', () => {
  expect(meta.filter((m) => (m.description?.length ?? 0) > 160).map((m) => `${m.file} (${m.description!.length})`)).toEqual([])
})

test('no two pages share a title', () => {
  const seen = new Map<string, string>()
  const dupes: string[] = []
  for (const { file, title } of meta) {
    if (!title) continue
    if (seen.has(title)) dupes.push(`${title}: ${seen.get(title)} and ${file}`)
    else seen.set(title, file)
  }
  expect(dupes).toEqual([])
})

test('review #1471: values are read as YAML (a quoted one without its quotes)', () => {
  expect(meta.find((m) => m.file.endsWith('icons.md'))!.description).toMatch(/^Built-in icons/)
})

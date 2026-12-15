// #852: search engines cut a meta description past about 160 characters, and two pages with one title look like one
// page in results. Every Markdown page's frontmatter is held to both.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const root = resolve(import.meta.dirname, '../src/pages')
const pages = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.md'))
const field = (text: string, key: string) => {
  const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? ''
  const raw = new RegExp(`^${key}:\\s*(.*)$`, 'm').exec(front)?.[1]?.trim()
  return raw?.startsWith('"') ? (JSON.parse(raw) as string) : raw
}
const meta = pages.map((file) => {
  const text = readFileSync(resolve(root, file), 'utf8')
  return { file, title: field(text, 'title'), description: field(text, 'description') }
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

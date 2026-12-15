// `clarusjs check` on Markdown pages: what a page passes its layout is no error on a layout that doesn't declare it.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { check } from '../../clarusjs/src/cli/check.ts'
import markdown from '../src/index.ts'

const typescript = resolve(import.meta.dirname, '../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-content-check-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const run = (layout: string) => {
  const root = project({
    'src/layouts/docs.tscl': layout,
    'src/pages/guide.md': '---\ntitle: Guide\ndescription: About it\n---\n\n## Install\n\nText.\n',
  })
  return check({ root, typescript, sources: [markdown({ layout: '/src/layouts/docs.tscl' })] }).diagnostics.map((d) => `${d.file} ${d.code} ${d.message}`)
}

test('#1172: a layout that declares only title is no error (description, path, headings are dropped)', () => {
  expect(run('<script lang="ts">\n  const { title } = defProps<{ title: string }>()\n</script>\n<html><head><title>{{ title }}</title></head><body><slot /></body></html>\n')).toEqual([])
}, 30_000)

test('#1172: a layout that declares them still gets them typed', () => {
  expect(run('<script lang="ts">\n  const { path } = defProps<{ path: number }>()\n</script>\n<html><body data-p="{{ path }}"><slot /></body></html>\n')).toEqual([expect.stringMatching(/^src\/pages\/guide\.md TS2322 /)])
}, 30_000)

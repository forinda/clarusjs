// #1676: every name a clarusjs entry point exports (its pinned declarations, test/api/*.d.ts.txt) is on a reference
// page, in its code: a signature, an example, an inline `name` or a ## name() heading. A new export without a reference entry fails here.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const api = resolve(import.meta.dirname, '../../clarusjs/test/api')
const pages = resolve(import.meta.dirname, '../src/pages/reference')
const markdown = readdirSync(pages).filter((f) => f.endsWith('.md')).map((f) => readFileSync(resolve(pages, f), 'utf8')).join('\n')
// The pages' code: fenced blocks, inline spans and headings (## defineHandler()): where an API name is documented
const code = [...markdown.matchAll(/^```[^\n]*\n([\s\S]*?)^```|`([^`\n]+)`|^#+ (.+)$/gm)].map((m) => m[1] ?? m[2] ?? m[3]).join('\n')
// The exports: each pinned declaration starts with a `// name` line; types only reached from them come after this line
const exported = (file: string) => [...readFileSync(resolve(api, file), 'utf8').split(/^\/\/ \w+ \(not exported here/m)[0]!.matchAll(/^\/\/ (\w+)$/gm)].map((m) => m[1]!)

test('#1676: every exported name has a reference entry', () => {
  const missing: string[] = []
  for (const file of readdirSync(api).filter((f) => f.endsWith('.d.ts.txt')))
    for (const name of exported(file))
      if (!new RegExp('\\b' + name + '\\b').test(code)) missing.push(`${file.replace('.d.ts.txt', '')}: ${name}`)
  expect(missing).toEqual([])
})

// #1676: every name a clarusjs entry point exports (its pinned declarations, test/api/*.d.ts.txt) is on a reference
// page: a ## name() heading, an inline `name`, a declaration in a code block, or an import of it. A new export without a reference entry fails here.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const api = resolve(import.meta.dirname, '../../clarusjs/test/api')
const pages = resolve(import.meta.dirname, '../src/pages/reference')
const markdown = readdirSync(pages).filter((f) => f.endsWith('.md')).map((f) => readFileSync(resolve(pages, f), 'utf8')).join('\n')
// Where a page documents a name: a heading (## defineHandler()), an inline span that is the name (`v`, `api()`,
// `Infer<S>`), or in a code block its declaration (function v, type X =, interface X) or an import of it from a clarusjs
// entry point. A variable an example happens to share a name with doesn't count (#1730 review).
const headings = [...markdown.matchAll(/^#+ (.+)$/gm)].map((m) => m[1]!)
const spans = [...markdown.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]!)
const fenced = [...markdown.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((m) => m[1]!).join('\n')
const imports = [...fenced.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'clarusjs[^']*'/g)].map((m) => m[1]!).join(',')
const documented = (name: string, entry: string) =>
  (name === 'default' && new RegExp(`import\\s+\\w+\\s+from\\s+'clarusjs/${entry}'`).test(fenced)) ||
  headings.some((h) => new RegExp('\\b' + name + '\\b').test(h)) ||
  spans.some((t) => new RegExp('^' + name + '(\\(|<|$)').test(t)) ||
  new RegExp('(function|type|interface|class|const)\\s+' + name + '\\b').test(fenced) ||
  new RegExp('(^|[\\s,])(type\\s+)?' + name + '(\\s+as\\s+\\w+)?\\s*(,|$)').test(imports)
// The exports: each pinned declaration starts with a `// name` line; types only reached from them come after this line
const exported = (file: string) => [...readFileSync(resolve(api, file), 'utf8').split(/^\/\/ \w+ \(not exported here/m)[0]!.matchAll(/^\/\/ (\w+)$/gm)].map((m) => m[1]!)

test('#1676: every exported name has a reference entry', () => {
  const missing: string[] = []
  for (const file of readdirSync(api).filter((f) => f.endsWith('.d.ts.txt')))
    for (const name of exported(file))
      if (!documented(name, file.replace('.d.ts.txt', ''))) missing.push(`${file.replace('.d.ts.txt', '')}: ${name}`)
  expect(missing).toEqual([])
})

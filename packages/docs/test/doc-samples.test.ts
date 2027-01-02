// #2239, #2240: samples a reader copies pass `clarusjs check --strict`, in getting started's project (its strict
// tsconfig and its lint rules): the layout, load() and testing samples, and the one-word component names the default
// lint flags (multi-word-name, CL0086).
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { afterAll, expect, test } from 'vitest'

const cli = resolve(import.meta.dirname, '../../clarusjs/src/cli/index.ts')
const pages = resolve(import.meta.dirname, '../src/pages')
// inside test/, so the docs package's node_modules resolve clarusjs and vitest
const app = mkdtempSync(resolve(import.meta.dirname, '.samples-'))
afterAll(() => rmSync(app, { recursive: true, force: true }))

/** The one fenced block of a page that contains `marker`, without a `{{-- path --}}` or `// path` first line. */
function sample(page: string, marker: string): string {
  const blocks = [...readFileSync(resolve(pages, page), 'utf8').matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((m) => m[1]!).filter((b) => b.includes(marker))
  expect(blocks, `${page}: one sample with ${marker}`).toHaveLength(1)
  return blocks[0]!.replace(/^(\{\{--.*--\}\}|\/\/ src\/.*)\n/, '')
}
const put = (path: string, text: string) => { mkdirSync(dirname(resolve(app, path)), { recursive: true }); writeFileSync(resolve(app, path), text) }

test('the samples pass clarusjs check --strict', () => {
  for (const file of ['tsconfig.json', 'vite.config.ts']) cpSync(resolve(import.meta.dirname, 'getting-started', file), resolve(app, file))
  // guide/layouts: a document layout and a page in it, a layout inside it
  put('src/layouts/site.tscl', sample('guide/layouts.md', "{{-- src/layouts/site.tscl --}}\n@import '~/styles.css'"))
  put('src/styles.css', '')
  put('src/pages/about.tscl', sample('guide/layouts.md', '{{-- src/pages/about.tscl --}}'))
  put('src/layouts/docs.tscl', sample('guide/layouts.md', "{{-- src/layouts/docs.tscl --}}\n@import siteLayout"))
  // learn/pages-and-data, guide/routing: load() with its context typed
  put('src/data/posts.ts', "export type Post = { slug: string; title: string; body: string }\nexport const posts: Post[] = [{ slug: 'hello', title: 'Hello', body: 'First post' }]\n")
  put('src/pages/posts/[slug].load.ts', sample('learn/pages-and-data.md', 'export function entries()'))
  put('src/pages/posts/[slug].tscl', sample('learn/pages-and-data.md', 'defProps<'))
  put('src/lib/session.ts', 'export async function userFrom(request: Request) { return request.headers.get(\'cookie\') ? { name: \'Ada\' } : undefined }\n')
  put('src/pages/account.load.ts', sample('guide/routing.md', "if (!user) return redirect('/login')"))
  put('src/pages/account.tscl', '<script lang="ts">\n  const { user } = defProps<{ user: { name: string } }>()\n</script>\n<p>{{ user.name }}</p>\n')
  // guide/api-routes: testing the built handler
  put('src/api.test.ts', sample('guide/api-routes.md', 'dist/server/index.mjs'))
  // components with two-word names (learn/first-island, learn/templates, guide/components, guide/styles)
  put('src/components/click-counter.tscl', sample('learn/first-island.md', 'let count = state(0)'))
  put('src/pages/index.tscl', sample('learn/first-island.md', '<click-counter />'))
  put('src/components/user-greeting.tscl', sample('guide/components.md', '{{-- components/user-greeting.tscl --}}'))
  put('src/pages/hello.tscl', sample('learn/templates.md', "@import userGreeting from '../components/user-greeting.tscl'"))
  put('src/components/user-card.tscl', sample('guide/styles.md', '{{-- components/user-card.tscl --}}'))
  put('src/components/featured.tscl', sample('guide/styles.md', "@import userCard from './user-card.tscl'"))
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', '--strict', app], { encoding: 'utf8' })
  expect(`${run.stdout}${run.stderr}`.trim()).toBe('No errors.')
  expect(run.status).toBe(0)
}, 60_000)

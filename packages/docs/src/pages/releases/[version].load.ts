import { execFileSync } from 'node:child_process'
import { release, releases } from '~/releases.ts'
import type { LoadContext } from './$types' // the route's context, with its params, generated (#1725, #896)

/** One release-notes page per version in the CHANGELOG. */
export function entries() {
  return releases.map((r) => ({ version: r.version }))
}

// Each release's date, from its tag (clarusjs@0.44.4): its notes don't change once released, so that is the page's
// sitemap lastmod (#2132), not the date of this template, which every release page shares. No git, or no tags: none.
let tags: Map<string, string> | undefined
function released(version: string): string | undefined {
  if (!tags) {
    try {
      const refs = execFileSync('git', ['for-each-ref', 'refs/tags/clarusjs@*', '--format=%(refname:short) %(creatordate:short)'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      tags = new Map(refs.trim().split('\n').filter(Boolean).map((line) => { const [tag = '', date = ''] = line.split(' '); return [tag.slice('clarusjs@'.length), date] as [string, string] }))
    } catch {
      tags = new Map()
    }
  }
  return tags.get(version)
}

/** The page's data: runs at build, once per version. */
export function load({ params }: LoadContext) {
  return { release: release(params.version), released: released(params.version) }
}

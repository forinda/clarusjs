import { release, releases } from '~/releases.ts'
import type { LoadContext } from './$types' // the route's context, with its params, generated (#1725, #896)

/** One release-notes page per version in the CHANGELOG. */
export function entries() {
  return releases.map((r) => ({ version: r.version }))
}

/** The page's data: runs at build, once per version. */
export function load({ params }: LoadContext) {
  return { release: release(params.version) }
}

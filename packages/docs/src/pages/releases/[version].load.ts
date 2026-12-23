import { release, releases } from '~/releases.ts'
import type { Params } from './$types' // the route's params, generated (#1725)

/** One release-notes page per version in the CHANGELOG. */
export function entries() {
  return releases.map((r) => ({ version: r.version }))
}

/** The page's data: runs at build, once per version. */
export function load({ params }: { params: Params }) {
  return { release: release(params.version) }
}

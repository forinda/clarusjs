// "This site, explained" (/guide/explained): the route manifest as a few numbers and one row per route, for the
// table island (filter, sort, sample size, columns). Build time only.

type Island = { component: string; count: number; attach: string }
type Manifest = { routes: Record<string, { mode?: string; islands: Island[]; js: { initialGzip: number; gzip: number } }> } | null

/**
 * One route: its section, its islands (as text, and how many), and its JavaScript (gzip bytes) on load and in all.
 * `measured`: false for a server route, whose JavaScript is decided per request (the manifest's zero isn't "none").
 */
export type Row = { route: string; section: string; mode: string; measured: boolean; islands: string; islandCount: number; load: number; all: number }

/** Sections by their first path segment, in the sidebar's order; anything else is Other. */
export const SECTIONS = ['Guide', 'Learn', 'Reference', 'Other'] as const
export const sectionOf = (route: string) => SECTIONS.find((s) => s !== 'Other' && (route === `/${s.toLowerCase()}` || route.startsWith(`/${s.toLowerCase()}/`))) ?? 'Other'

export const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`

export function explain(manifest: Manifest) {
  const rows: Row[] = Object.entries(manifest?.routes ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([route, r]) => ({
      route,
      section: sectionOf(route),
      mode: r.mode ?? 'static',
      measured: r.mode !== 'server',
      islands: r.islands.map((i) => i.component + (i.count > 1 ? ' ×' + i.count : '') + (i.attach === 'load' ? '' : ' (' + i.attach + ')')).join(', ') || 'none',
      islandCount: r.islands.reduce((n, i) => n + i.count, 0),
      load: r.js.initialGzip,
      all: r.js.gzip,
    }))
  return {
    stats: {
      pages: rows.length,
      noJs: rows.filter((r) => r.measured && r.load === 0).length,
      withIslands: rows.filter((r) => r.islandCount).length,
      heaviest: kb(Math.max(0, ...rows.map((r) => r.load))),
    },
    rows,
  }
}

/**
 * The rows as the table island's props: each island list once, and a row as `[route, island list, load, all, measured]`.
 * The objects with their keys, for 230 routes, were 72 KB of the page's HTML; packed, they're 23 KB (both in December 2026).
 * ponytail: still grows with every page (a route and a few numbers each); load the rows in the browser if it nears 32 KB.
 */
export type Packed = { readonly islands: readonly (readonly [text: string, count: number])[]; readonly rows: readonly (readonly [route: string, islands: number, load: number, all: number, measured: 0 | 1])[] }

export function pack(rows: Row[]): Packed {
  const islands: [string, number][] = []
  const index = new Map<string, number>()
  const of = (r: Row) => {
    if (!index.has(r.islands)) index.set(r.islands, islands.push([r.islands, r.islandCount]) - 1)
    return index.get(r.islands)!
  }
  return { islands, rows: rows.map((r) => [r.route, of(r), r.load, r.all, r.measured ? 1 : 0]) }
}

/** The table's rows again, in the browser (`mode` isn't sent: the table doesn't show it). */
export const unpack = ({ islands, rows }: Packed): Omit<Row, 'mode'>[] =>
  rows.map(([route, i, load, all, measured]) => ({ route, section: sectionOf(route), measured: measured === 1, islands: islands[i]![0], islandCount: islands[i]![1], load, all }))

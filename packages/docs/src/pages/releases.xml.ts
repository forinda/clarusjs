// The release notes as an RSS feed, written into the build once (prerender, #872): a static file a feed reader
// fetches, no server needed. One item per release, newest first, linking to its page.
import { releases, summary } from '../releases.ts'

export const prerender = true

const SITE = 'https://clarusjs.com'
const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const GET = () => {
  const items = releases.map((r) => `    <item>
      <title>clarusjs ${xml(r.version)}</title>
      <link>${SITE}/releases/${xml(r.version)}</link>
      <guid isPermaLink="true">${SITE}/releases/${xml(r.version)}</guid>
      <description>${xml(summary(r))}</description>
    </item>`)
  const feed = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0">
  <channel>
    <title>clarusjs releases</title>
    <link>${SITE}/releases</link>
    <description>Every clarusjs release and what changed in it.</description>
${items.join('\n')}
  </channel>
</rss>
`
  return new Response(feed, { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } })
}

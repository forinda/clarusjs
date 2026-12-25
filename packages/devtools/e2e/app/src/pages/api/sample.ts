import { defineHandler } from 'clarusjs/server'

// The runner's preview: one answer per ?as, in the formats it shows differently.
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
export const GET = defineHandler(({ query }) => {
  switch (query.as) {
    case 'html': return new Response('<h1>Hi from HTML</h1><script>parent.document.title = "ran"</script>', { headers: { 'content-type': 'text/html; charset=utf-8' } })
    case 'png': return new Response(PNG, { headers: { 'content-type': 'image/png' } })
    case 'bin': return new Response(new Uint8Array(1536), { headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="data.bin"' } })
    default: return { user: { name: 'Ada', tags: ['a', 'b'] }, ok: true }
  }
})

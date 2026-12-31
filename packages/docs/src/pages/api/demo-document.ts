// The "Emails" guide's demo (#2120 P2): an endpoint renders a .tscl email with renderDocument(), as server code would
// before sending it: a whole document, its CSS in one <style> in the head.
import { renderDocument } from 'clarusjs/views'
import type { RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = async ({ request }) => {
  const query = new URL(request.url).searchParams
  const html = await renderDocument('emails/receipt', { name: query.get('name') ?? 'friend', total: query.get('total') ?? '$0' })
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

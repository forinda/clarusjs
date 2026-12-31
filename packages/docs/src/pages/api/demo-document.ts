// The "Emails" guide's demo (#2120 P2): an endpoint renders a .tscl email with renderDocument(), as server code would
// before sending it: a whole document, its CSS in one <style> in the head. With ?text, its plain-text version, from
// renderText().
import { renderDocument, renderText } from 'clarusjs/views'
import type { RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = async ({ request }) => {
  const query = new URL(request.url).searchParams
  const props = { name: query.get('name') ?? 'friend', total: query.get('total') ?? '$0' }
  if (query.has('text')) return new Response(await renderText('emails/receipt', props), { headers: { 'content-type': 'text/plain; charset=utf-8' } })
  const html = await renderDocument('emails/receipt', props)
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

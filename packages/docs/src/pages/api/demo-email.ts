// The "Template engines" guide's demo (#2120): an endpoint renders an EJS email with render(), as server code
// would before sending it. EJS's <%= %> escapes what it inserts, so a name with markup comes out as text.
import { render } from 'clarusjs/views'
import type { RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = async ({ request }) => {
  const query = new URL(request.url).searchParams
  const html = await render('emails/welcome', { name: query.get('name') ?? 'friend', plan: query.get('plan') })
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

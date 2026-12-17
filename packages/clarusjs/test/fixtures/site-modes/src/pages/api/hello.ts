// An endpoint (#95): GET and POST, with the user handle() resolved.
import type { RequestHandler } from 'clarusjs/server'

// ?missing: the endpoint's own 404, which preview passes on as it is (#872)
export const GET: RequestHandler = ({ locals, request }) =>
  new URL(request.url).searchParams.has('missing') ? Response.json({ error: 'no such greeting' }, { status: 404 }) : Response.json({ hello: locals.user ?? 'nobody' })

export const POST: RequestHandler = async ({ request }) => Response.json({ echo: await request.json() }, { status: 201 })

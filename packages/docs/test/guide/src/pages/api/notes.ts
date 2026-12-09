// An endpoint: POST /api/notes
import type { RequestHandler } from 'clarusjs/server'

export const POST: RequestHandler = async ({ request }) => {
  const { text } = await request.json()
  if (typeof text !== 'string' || !text) return Response.json({ error: 'text is required' }, { status: 422 })
  return Response.json({ text }, { status: 201 })
}

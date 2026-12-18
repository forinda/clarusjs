// POST /api/notes: what the browser app.notes.add() sends. The note is the visitor's (the plugin's request value).
import type { RequestHandler } from 'clarusjs/server'
import { app } from 'clarusjs/server'

export const POST: RequestHandler = async ({ request, locals }) => {
  const { text } = (await request.json()) as { text?: unknown }
  if (typeof text !== 'string' || !text.trim()) return Response.json({ error: 'text is required' }, { status: 400 })
  return Response.json(app.notes.add(text.trim(), locals.notes.visitor), { status: 201 })
}

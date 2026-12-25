// Stores the posted file with app.files and answers its URL. The site has no route for /uploads: a 200 there is Apache.
import { app, type RequestHandler } from 'clarusjs/server'

export const POST: RequestHandler = async ({ request }) => {
  const file = (await request.formData()).get('file')
  if (!(file instanceof File)) return new Response('no file', { status: 400 })
  const key = `smoke/${crypto.randomUUID()}-${file.name}`
  await app.files.put(key, file)
  return Response.json({ url: app.files.url(key) })
}

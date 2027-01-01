// The Background work guide's proof (#2162): POST answers at once, and its work ends after the answer, kept going by
// waitUntil(). GET ?id= says whether it has. In memory, so one server's: on Netlify another instance may answer GET.
import { waitUntil, type RequestHandler } from 'clarusjs/server'

const finished = new Set<string>()

export const POST: RequestHandler = () => {
  const id = crypto.randomUUID()
  waitUntil(new Promise((done) => setTimeout(done, 300)).then(() => { finished.add(id) }))
  return Response.json({ id, done: finished.has(id) }, { headers: { 'cache-control': 'no-store' } })
}

export const GET: RequestHandler = ({ request }) =>
  Response.json({ done: finished.has(new URL(request.url).searchParams.get('id') ?? '') }, { headers: { 'cache-control': 'no-store' } })

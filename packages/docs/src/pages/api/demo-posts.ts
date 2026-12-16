// Fetching recipes (a feed, optimistic): posts and their likes, kept in this process's memory (a demo; the newest 20).
// GET answers { posts }. POST { text } publishes a post; POST { like: id, on } likes or unlikes one. Each answer comes
// after a moment; with ?fail=1 it fails (503) instead, so the page can show the rollback. POST is a defineHandler(): a
// body of the wrong shape gets a 400 with problem details before the handler runs.
import { defineHandler, type StandardSchemaV1 } from 'clarusjs/server'

type Post = { id: number; text: string; likes: number; liked: boolean }
let next = 3
let posts: Post[] = [
  { id: 2, text: 'Islands attach only where there is something to do.', likes: 4, liked: false },
  { id: 1, text: 'Hello from the demo feed.', likes: 12, liked: false },
]
const headers = { 'cache-control': 'no-store' }
const fail = (message: string) => Response.json({ error: message }, { status: 503, headers })

// A defineHandler() returning data: api('/api/demo-posts', 'GET') is typed { posts: Post[] } from it.
export const GET = defineHandler({}, () => ({ posts }))

type Body = { text?: string; like?: number; on?: boolean }
// A Standard Schema written by hand, as the site uses no schema library: Zod, Valibot or ArkType work the same.
const body: StandardSchemaV1<Body> = {
  '~standard': {
    version: 1,
    vendor: 'clarusjs-docs',
    validate(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return { issues: [{ message: 'Expected an object', path: [] }] }
      const v = value as Record<string, unknown>
      const want = { text: 'string', like: 'number', on: 'boolean' } as const
      const issues = Object.entries(want).filter(([k, t]) => v[k] !== undefined && typeof v[k] !== t).map(([k, t]) => ({ message: `Expected a ${t}`, path: [k] }))
      return issues.length ? { issues } : { value: v as Body }
    },
  },
}

export const POST = defineHandler({ body }, async ({ body, url }) => {
  await new Promise((done) => setTimeout(done, 400))
  const failing = url.searchParams.get('fail')
  if (body.like !== undefined) {
    if (failing) return fail('The like wasn’t saved.')
    const post = posts.find((p) => p.id === Number(body.like))
    if (!post) return Response.json({ error: 'No such post.' }, { status: 404, headers })
    if (post.liked !== Boolean(body.on)) post.likes += body.on ? 1 : -1
    post.liked = Boolean(body.on)
    return Response.json(post, { headers })
  }
  if (failing) return fail('The post wasn’t published.')
  const text = String(body.text ?? '').trim().slice(0, 280)
  if (!text) return Response.json({ error: 'Write something first.' }, { status: 400, headers })
  const post = { id: next++, text, likes: 0, liked: false }
  posts = [post, ...posts].slice(0, 20)
  return Response.json(post, { headers })
})

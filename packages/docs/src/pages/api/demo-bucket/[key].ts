// The Storage guide's simulated bucket (#1616): PUT takes a file only with a valid, unexpired signature from
// /api/demo-presign, as S3 does; GET serves it back as an attachment. Kept in this process's memory (the newest 20,
// 256 KB each): a demo, not storage.
import type { RequestHandler } from 'clarusjs/server'
import { verify } from './sign.ts'

const objects = new Map<string, { bytes: ArrayBuffer; type: string }>()
const KEY = /^[0-9a-f-]{36}$/

export const PUT: RequestHandler = async ({ params, request, url }) => {
  const expires = Number(url.searchParams.get('expires'))
  const type = url.searchParams.get('type') ?? ''
  const given = url.searchParams.get('sig') ?? ''
  if (!KEY.test(params.key) || !(expires > Date.now()) || !(await verify(given, 'PUT', params.key, type, expires))) return new Response('Forbidden', { status: 403 })
  if (request.headers.get('content-type') !== type) return new Response('Content-Type differs from the signed one', { status: 403 })
  const bytes = await request.arrayBuffer()
  if (bytes.byteLength > 256 * 1024) return new Response('Too large', { status: 413 })
  objects.set(params.key, { bytes, type })
  for (const old of objects.keys()) if (objects.size > 20) objects.delete(old)
  return new Response(null, { status: 200 })
}

export const GET: RequestHandler = ({ params }) => {
  const found = objects.get(params.key)
  if (!found) return new Response('Not found', { status: 404 })
  // An attachment, from its own path: an uploaded HTML file can't run as this site's page.
  return new Response(found.bytes, { headers: { 'content-type': found.type, 'content-disposition': 'attachment', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } })
}

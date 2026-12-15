// Pages and routes guide (catch-all routes): one endpoint for every path under /api/demo-rest, as an auth library or
// sub-router mounts. `path` is the rest of the URL, decoded: /api/demo-rest/a/b → 'a/b'.
import type { RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = ({ params }) => Response.json({ path: params.path })

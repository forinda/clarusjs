---
'clarusjs': minor
---

`createMiddleware(root?, { static, notFound, origin, allowedHosts })` from `clarusjs/node` (experimental): a `(req, res, next)` middleware for Express, Connect or Fastify (through `@fastify/middie`). It answers the built site's files and server routes and calls `next()` for anything else, so the host's own routes after it run (`notFound: true` answers the 404 page instead; `static: false` leaves files to the host). Mounted under a path, that path must be the build's `base`: otherwise each request gets an error naming both. A body a parser before it read and can't send on is answered with problem details saying to mount clarusjs first.

As a middleware it refuses (400) a path that only normalizes to another (`/x/../admin`, `//admin`, `/%61dmin`): the host's own routes and guards before it matched the path as sent.

An escaped slash or backslash (`/admin%2fsecret`) is refused too, so it can't get past a host's guard on `/admin`.

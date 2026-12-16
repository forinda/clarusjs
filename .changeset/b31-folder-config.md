---
'clarusjs': minor
---

A `+config.ts` in a folder of endpoints sets options for every endpoint below it (#1621), the body limit for now: `export const config: EndpointConfig = { bodyLimit: 50_000_000 }`. An endpoint's own limit wins, then the nearest folder's, outer folders', the folder's entry in `api.dirs`, and the site's. The files are loaded with the server, so a route's limit is known before its body is read; a bad value stops the build, naming the file. With several route folders (#1620), guards and `+config.ts` go by URL: `src/pages/api/+guard.ts` guards `/api/*` whichever folder serves it. New `EndpointConfig` type in `clarusjs/server`.

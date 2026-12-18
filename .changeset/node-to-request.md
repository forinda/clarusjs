---
'clarusjs': minor
---

`clarusjs/node` exports `toRequest(req, { origin, limit, res })` and `sendResponse(res, response)` (experimental), the Node ⇄ fetch bridge `clarusjs serve` uses, for serving the built handler from a server of your own (Express, Fastify, plain `node:http`). A body a parser in front already read (`req.body`: a Buffer, a string, JSON, a flat urlencoded form) is sent on from that; a nested form or multipart body throws, saying to mount clarusjs before body parsers.

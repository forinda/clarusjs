---
'clarusjs': minor
---

`clarusjs serve` compresses what the client accepts (#2151): Brotli, else gzip, for text: a complete answer of 1 KB or more, and one that streams whatever its size. That covers a server route's answer and a file with no precompressed copy from `compress: true`, sent with `Vary: Accept-Encoding`. An event stream and an answer marked `Cache-Control: no-transform` are sent as they are. It's on by default; turn it off for a proxy in front that compresses with `--no-compress`, or `compress: false` for `serve()`, `createListener()` and `createMiddleware()` from `clarusjs/node`.

`sendResponse()` now sends a `Content-Length` with an answer that's complete when it's sent, up to 1 MB, such as most rendered pages. One that streams is still sent in chunks as it comes.

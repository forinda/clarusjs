---
'clarusjs': minor
---

Request bodies on Node are capped: `clarusjs serve`, `createListener()`, the dev server and `vite preview` answer `413` to a request declaring a body over 1 MB, and a body streamed past the limit fails to read instead of growing in memory. Set `BODY_LIMIT` (bytes) to raise it, for uploads.

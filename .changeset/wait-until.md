---
'clarusjs': minor
---

`waitUntil(promise)` from `clarusjs/server` (experimental) keeps work going after the answer is sent: Cloudflare's `ctx.waitUntil()`, Netlify's `context.waitUntil()` and Vercel's request context are told to wait for it, and `clarusjs serve` waits for it on `SIGTERM` before it exits. A failure goes to `handleError()` and the log. See the new Background work guide (#2162).

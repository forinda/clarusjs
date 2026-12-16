---
'clarusjs': minor
---

`clarusjs/fetch` reads streams and reports upload progress (#1612): `events(source)` yields server-sent events and `ndjson(source)` yields NDJSON values as they arrive (async iterables; `source` is a URL, requested with any method and body, or a fetched body; leaving the loop cancels the request), and `upload(url, { onProgress })` is `request()` sent with XMLHttpRequest, reporting the bytes sent; it refuses the options XMLHttpRequest can't honour (`redirect: 'error'` or `'manual'`, `credentials: 'omit'`, `mode: 'same-origin'`) before sending anything. Each is its own export: an island pays only for what it imports (about 0.35 to 0.5 KB gzip each on top of `request()`).

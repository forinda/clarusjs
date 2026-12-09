---
'clarusjs': patch
---

A server endpoint, a page's `.load.ts` or a dynamic route's `entries()` module that fails to import now answers the 500 (page or plain text), is logged once with its stack and reaches `handleError()`, instead of making `fetch()` reject.

A dynamic route whose `.load.ts` fails to import, or whose `entries()` fails, is tried again on the next request instead of answering 500 until the server restarts.

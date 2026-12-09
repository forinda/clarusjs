---
'clarusjs': patch
---

A server endpoint, a page's `.load.ts` or a dynamic route's `entries()` module that fails to import now answers the 500 (page or plain text), is logged once with its stack and reaches `handleError()`, instead of making `fetch()` reject.

A dynamic route whose `entries()` fails is asked again on the next request instead of answering 500 until the server restarts. A `.load.ts` that throws while it is first evaluated keeps answering 500 until the server restarts: the runtime keeps a module's evaluation error, so importing it again fails the same way.

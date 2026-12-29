---
"clarusjs": patch
---

A `defineHandler()` with a body schema answers 415 problem details, listing the types it reads in `accept`, for a body of another type: `text/plain` (what `fetch()` sends for a string body without a `Content-Type`) or none given. Before, the body wasn't read and the schema reported it missing (400) (#1922).

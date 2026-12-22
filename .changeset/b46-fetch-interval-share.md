---
'clarusjs': patch
---

`clarusjs/fetch`: interval and focus refetches of resources sharing one `key` now share the request in flight, as other callers of that key do, instead of each making its own. `refetch()` still makes a request of its own.

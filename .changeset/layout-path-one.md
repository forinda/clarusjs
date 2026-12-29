---
"clarusjs": patch
---

A layout's `path` is the same on every answer: the page's path without a trailing slash, as fragments and the head already had it, on a full load too (`/x/` gave `/x/`), and in the client router without the base (it passed the URL's path as it was) (#1966).

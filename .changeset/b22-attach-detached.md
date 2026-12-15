---
'clarusjs': patch
---

An island taken out of the page while its chunk loads (by a navigation swap, an `@if` or a `@for` row) no longer attaches to the detached markup; put back, it attaches on the next pass (#834).

---
'clarusjs': patch
---

The 404 and 500 pages render within the visitor's request: `handle()` runs once, not again for the error page with an empty request, and their `load()` sees that request's `locals` and cookies. Before, a `handle()` that redirected anonymous visitors turned every error page into plain text, and a signed-in visitor's 404 page rendered as anonymous.

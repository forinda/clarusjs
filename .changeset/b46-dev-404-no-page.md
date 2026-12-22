---
'clarusjs': patch
---

`vite dev` answers an unknown path with the handler's own 404 (`Not Found`) when the site has no 404 page, as `clarusjs serve` does, instead of Vite's "Cannot GET". A page deleted while it is open now reloads to that 404 too.

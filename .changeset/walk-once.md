---
"clarusjs": patch
---

The Vite plugin lists a folder's components and pages from disk once, and again only after a file is added or removed, rather than on every request for the list (a small build walked `src` 17 times). Cached parses are matched by the component names object instead of by its JSON on each call. A docs-site build went from about 17 s to 14 s.

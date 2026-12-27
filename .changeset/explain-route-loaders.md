---
'clarusjs': patch
---

`clarusjs explain` and the build's manifest count a server route's layout and component loaders as its data, not only its page's own `load()`: a route whose data comes from a `+layout.load.ts` says "its layouts' or components' load() runs on every request" instead of "no loader", and whether any of those loaders reads cookies. `--flow` no longer lists a page `load()` step for a page that has none. A comment that mentions cookies in a loader is no longer taken for reading them (#854).

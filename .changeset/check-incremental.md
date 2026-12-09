---
'clarusjs': patch
---

`clarusjs check` is incremental: it keeps its generated files and TypeScript's build info (`.clarusjs/check.tsbuildinfo`) between runs, so a second check only rechecks what changed. Components added, edited or deleted since the last run are seen as before.

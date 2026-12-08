---
'clarusjs': patch
---

A `scope()` whose function throws, or whose deferred wiring (a `[use]` behaviour) throws, now undoes what it had wired before the error (effects, listeners, cleanups). An island whose attach fails leaves no handler behind, so the clicks and submits held while it loaded happen as they would without the island.

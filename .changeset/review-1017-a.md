---
"clarusjs": patch
---

A built client route whose `load()` reads the manifest (`readManifest()`) gets its `__data.json` written again with the manifest, as its shell already was, now that the two share one `load()`.

---
"clarusjs": patch
---

When `handle()` answers with its own response after calling `resolve()`, or throws after it, the answer it dropped has its body cancelled, so an event stream behind it stops (#2001).

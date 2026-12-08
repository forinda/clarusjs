---
"clarusjs": patch
---

The dev server resolves each file's real path once, and again only after a file is added or removed, instead of thousands of times per edit. A template edit on a 200-page app now shows in about 70 ms instead of about 95 ms.

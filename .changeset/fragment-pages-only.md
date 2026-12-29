---
"clarusjs": patch
"@clarusjs/deploy": patch
---

Fragment navigation only swaps in answers that are pages: a download (`Content-Disposition: attachment`) or a sandboxed file loads normally instead. `cpanelStorage()` refuses keys named like a page's own files (`index.frag.html`, `__data.json`) (#1993).

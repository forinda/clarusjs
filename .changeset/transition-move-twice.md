---
"clarusjs": patch
---

A row of an `@transition` list moved again while it was still moving slides to its new place instead of jumping there (#912). The first move ended when the second cancelled its transition, and took the `-move` class off the row while the second move needed it. Seen in Chromium and Firefox.

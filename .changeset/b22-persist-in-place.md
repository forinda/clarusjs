---
"clarusjs": patch
---

Fragment navigation: a `data-cl-persist` element no longer leaves the page while the swap moves it. The new page goes in first, then each kept element moves into its spot with `moveBefore()` where the browser has it (Chromium), so a kept iframe isn't reloaded and an open modal dialog stays modal (#903). The new page's own copy of a kept element is never put in the page.

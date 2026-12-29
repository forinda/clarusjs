---
"clarusjs": patch
---

`attach="idle"` attaches at most 2 seconds after it's scheduled, when the page stays busy (`requestIdleCallback`'s timeout), instead of waiting for idle time that may never come (#1971).

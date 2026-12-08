---
"@clarusjs/ui-primitives": patch
---

`exit()` no longer waits forever on a paused animation: it waits for running, finite ones only, and at most for the longest one's time left (plus 50 ms), so one paused during the wait doesn't hold the close either.

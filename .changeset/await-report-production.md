---
'clarusjs': patch
---

An island's `@await` without `@catch` whose current promise rejects is now reported in production too, through `reportError()` (the console and window `error`), where it was silent; development still logs the message naming the component (#867).

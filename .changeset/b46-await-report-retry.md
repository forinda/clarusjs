---
'clarusjs': patch
---

An `@await` without `@catch` in an island: when a window `error` listener starts a new run while the rejection is reported (a retry), the retry now stays pending instead of the old rejection replacing it.

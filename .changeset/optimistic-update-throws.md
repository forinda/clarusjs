---
"clarusjs": patch
---

An optimistic `action()` whose `update()` or `key()` throws fails the call as a failed request does: `run()` resolves `undefined`, `error` and `onError` get the error, `runAsync()` rejects with it. Before, the error escaped `run()` and left the key's count of edits raised, so a later failing edit wasn't rolled back (#1920).

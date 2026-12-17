---
'clarusjs': minor
---

`action(fn, { invalidates })` (#1105): the cache keys a call changes, as a list (`[['posts'], ['post', id]]`) or a function of its input. They're invalidated when the call succeeds, before `onSuccess`, in place of `invalidate()` calls in `onSuccess`.

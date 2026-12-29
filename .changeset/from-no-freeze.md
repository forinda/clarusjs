---
"clarusjs": patch
---

`from()` never freezes a library's own objects in development, as `state()` does its own: a Svelte store's `update()` that changes its object in place, or a Zustand state object, no longer throws or ends up frozen (#1899).

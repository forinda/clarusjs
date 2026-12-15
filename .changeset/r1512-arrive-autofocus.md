---
"clarusjs": patch
---

Arrival focus after a navigation: a disabled `[autofocus]` field no longer keeps focus from going to the heading, a swapped region marked `autofocus` itself takes focus, and an `[autofocus]` field in a `data-cl-persist` element that arrived new (no live element kept, or a client route) takes focus; only one in an element actually kept across the swap is skipped (#905, #1512 review).

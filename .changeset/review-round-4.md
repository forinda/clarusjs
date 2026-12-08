---
"clarusjs": patch
---

Fixes from review: an effect reading a `derived()` whose computation threw runs again once the input is fixed; an effect that stops itself no longer subscribes to what it reads after; a write under `switch (typeof window)` or a loop on a browser check is kept when state resumes; a written `shared()` store recomputes its derived values on the server like `state()`; and a `__cl_` loop name is refused only in an island's `@for`, where it collides, so a loop rendered on the server compiles as before.

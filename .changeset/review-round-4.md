---
"clarusjs": patch
---

Fixes from review: an effect reading a `derived()` whose computation threw runs again once the input is fixed; an effect that stops itself no longer subscribes to what it reads after; a write under `switch (typeof window)` or a loop on a browser check is kept when state resumes; a written `shared()` store recomputes its derived values on the server like `state()`; and a loop rendered only on the server takes any item name again.

**Deprecated:** an `@for` item or `let` alias starting with `__cl_` in an island now compiles with a warning, and becomes an error in the next minor version. The browser code of a row uses `__cl_` names of its own (`__cl_h`, `__cl_text`, …), so such a name can break the row. Rename it.

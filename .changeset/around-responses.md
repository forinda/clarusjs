---
"clarusjs": patch
---

A `+around.ts` hook treats Responses as a guard does: a thrown `redirect()` or `error()` is the answer (it was a 500, "around() failed: [object Response]"), a returned `error(403)` gets the site's `src/pages/403.tscl` on a page, and HEAD gets no body from a hook's own answer (#2222).

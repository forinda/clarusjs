---
"clarusjs": patch
---

A form with `[engine]` and no `submit` option is sent again once it's valid, as documented. Chromium ignores `requestSubmit()` while a form is still firing its submit event, and the engine's check usually finished within that event, so the form was never sent. The engine now waits one task before sending it.

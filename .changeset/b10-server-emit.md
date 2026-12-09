---
'clarusjs': patch
---

`emit()` does nothing on the server (it returns `true`), so a component whose script sends an event as it runs no longer fails to render with "emit is not defined" (#833).

---
'clarusjs': minor
---

New: `mountForm()` from `clarusjs/forms/testing` (experimental), a test helper that mounts a form's HTML in a DOM (happy-dom, jsdom), connects the forms engine over its values and drives it as a user would: `type()`, `leave()`, `submit()`, `flush()`. Tests only: no browser bundle imports it (#1759).

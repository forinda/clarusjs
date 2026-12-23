---
'clarusjs': minor
---

New: a server page takes a form's `POST` when its `.load.ts` exports one, CSRF-checked as an endpoint is, after the page's guards. `fail(status, { values, errors })`, or a `defineHandler()` body from a form that fails its schema, renders the page again at that status, its `load()` given `posted` (the values sent and the errors by dotted path), so a form without JavaScript comes back filled in with each error by its field. Other answers (a `303` redirect) pass through (#1754).

---
'clarusjs': minor
---

`Posted` takes the shape you expect of a failed post's values, `Posted<Partial<Signup>>` (default `unknown`), so a page whose `load()` passes `posted` on can type its input and pass `clarusjs check` (#1800). The forms guide's "Errors on the page" sample and the reference show it.

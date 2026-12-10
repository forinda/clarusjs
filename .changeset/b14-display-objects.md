---
'clarusjs': minor
---

`{{ value }}` shows an array or a plain object as JSON, indented by two spaces, as Vue does: `{{ user }}` prints `{ "name": "Ada" }` instead of `[object Object]`. A `Map` or a `Set` is labelled `Map(n)` or `Set(n)`; anything else, a `Date` or an object with its own `toString()` included, prints as `String()` gives it, and `null` and `undefined` still print nothing. The server and the browser show the same text, before and after an island updates. Attribute values are unchanged. The browser runtime grows by 118 B gzip.

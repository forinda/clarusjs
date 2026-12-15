---
'clarusjs': patch
---

`href()` refuses '.' and '..' as a param value, as it already did for a catch-all's segments: `href('/users/[id]', { id: '..' })` (or an empty value) now throws instead of returning `/users/..`.

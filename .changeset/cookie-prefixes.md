---
'clarusjs': patch
---

`cookies.set()` checks `__Secure-` and `__Host-` names as browsers do: such a cookie is `Secure` by default even in the dev server, and setting one with `secure: false` (or, for `__Host-`, a `path` other than `/` or a `domain`) is an error, instead of a cookie the browser silently drops.

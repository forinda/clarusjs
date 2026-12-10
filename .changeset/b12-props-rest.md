---
'clarusjs': patch
---

A script may destructure its props object with a name that is also a prop, rest included: `const props = defProps<T>()` then `const { tone, ...rest } = props`. The server module no longer fails to load ("Identifier 'tone' has already been declared") and the browser compile no longer fails with an unlocated `<script>:1:21` error: a prop whose name the script declares itself is bound to a `__cl_` local.

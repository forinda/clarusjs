---
'clarusjs': patch
---

`clarusjs check` no longer reports false errors ("This expression is not callable", "Left side of comma operator is unused") on a component whose script starts with `(` or `[`: the declarations it generates for the inputs and contexts end with `;`.

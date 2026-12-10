---
'clarusjs': patch
---

`clarusjs check` accepts a script that destructures the object form of `defProps()` itself (`const props = defProps<T>()`, then `const { tone, ...rest } = props`), instead of reporting "Cannot redeclare block-scoped variable 'tone'".

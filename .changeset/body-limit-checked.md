---
'clarusjs': patch
---

`BODY_LIMIT` is checked when the server starts (`clarusjs serve`, `createListener()`, the dev server, `vite preview`): a value that isn't a positive whole number of bytes (`0`, `abc`, `-5`, `1.5MB`) is an error naming it, instead of quietly becoming 1 MB.

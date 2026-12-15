---
'clarusjs': patch
---

`clarusjs check`: an error at a quoted static attribute on a component tag (`<card my-thing="d" />`, an unknown prop) now has its `file:line:col` at the attribute's name, instead of no location.

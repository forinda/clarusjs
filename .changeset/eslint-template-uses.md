---
"@clarusjs/eslint-plugin": patch
---

`no-unused-vars` counts more of the template's reads as uses: a name read only in `@placeholder { … }`, through a spread (`{{ [...items] }}`, `sum(...args)`), in `@transition (…)` around an `@await`, or as a `@slot` param's default is no longer reported unused (#2069).

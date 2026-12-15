---
'clarusjs': patch
---

`clarusjs check`: a type guard (`function isGroup(x: Item | Group): x is Group`) narrows an input on its false side too, in an `@else` branch, a ternary (`isGroup(entry) ? … : entry.href`), `&&`/`||` and a handler inside the branch. Inputs are readonly copies of their types, which TypeScript's false side didn't narrow, so `entry.href` was reported as missing (#1505).

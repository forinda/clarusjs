---
"clarusjs": patch
---

`schema()` (experimental, `clarusjs/seo`) names the field for more mistakes: a field named `__proto__` (dropped before), a value that refers to itself (a bare `RangeError`), `undefined` in a list ("is a undefined"), a URL with no host (`https://` passed) and, in `date()`, a string that isn't ISO 8601 (`Tuesday 5` passed). The other helpers' URLs need a host too (#2232).

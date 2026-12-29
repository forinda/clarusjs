---
"clarusjs": patch
---

`cookies.set()` refuses a `maxAge` that isn't a finite number and an `expires` that isn't a valid Date, instead of writing `Max-Age=NaN` or `Expires=Invalid Date` (#2005).

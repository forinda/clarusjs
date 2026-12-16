---
'clarusjs': patch
---

`Serialize<T>` (the type `api()` gives an answer) keeps tuples: `[number, Date]` is `[number, string]`, not `(number | string)[]` (#1601). A tuple with extra properties (which JSON drops) stays a plain tuple.

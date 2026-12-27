---
"clarusjs": minor
---

`clarusjs check` reports a key in a component spread written as an object literal (`<card [...]="{ tittle: 1 }" />`) that the component doesn't take: neither one of its inputs nor an attribute it passes to its root. The error is at the key, as for one written on the tag. A value spread whole (`<post-card [...]="post" />`) still passes with fields the component doesn't take. At runtime those keys were already dropped (#830).

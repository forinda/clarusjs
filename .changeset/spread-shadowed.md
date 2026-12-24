---
'clarusjs': minor
---

A new lint rule, `spread-shadowed` (a warning): a key of a literal `[...]="{ … }"` object that an attribute written on the same tag takes, or on a component tag a written prop. Written ones win whatever the order, so the key is dropped; the rule says so at the key. Compared in lowercase on elements; `class` and `style` merge and aren't reported. A spread of a variable or a call isn't checked (#1792).

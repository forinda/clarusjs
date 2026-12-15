---
"clarusjs": patch
---

An island whose child component contains a form with a control named like an attribute method (`getAttribute`, `setAttribute`, …) now attaches and updates: its attributes are compared and set through `Element.prototype` (#1229, #844, #1512 review).

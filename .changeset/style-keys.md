---
"clarusjs": patch
---

A style object's keys (`[style]="{ … }"`, `styleValue()`) are checked as its values are: a key that isn't a property name or a custom property is dropped (#1994).

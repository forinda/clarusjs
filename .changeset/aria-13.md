---
"clarusjs": patch
---

WAI-ARIA 1.3's `sectionheader` and `sectionfooter` roles and `aria-actions` are known: `clarusjs check` no longer reports `role="sectionheader"` as a type error (TS2345), nor the lint rules `aria-actions` as "not an ARIA attribute" (#2210).

---
"clarusjs": patch
---

A `<select>`, checkbox or radio picked while its island loads keeps the pick at attach, and the replayed `change` writes it to state, as a text field typed in already did (#1907).

---
"clarusjs": patch
---

`clarusjs/forms`: a rule whose test throws counts as unmet (its message shows and the form doesn't submit) and is logged, instead of the error escaping and leaving every field of the form unchecked (#1928).

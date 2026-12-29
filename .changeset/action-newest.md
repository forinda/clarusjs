---
"clarusjs": minor
---

`action()`: with calls running side by side, `result` and `error` are the newest call's. An older call that answers after a newer one has is dropped, instead of whichever finished last winning (#1951).

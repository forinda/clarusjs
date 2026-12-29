---
"clarusjs": minor
---

`perPage()`: a keyed store (`state(x, { key })`) that the next page sends resets to that page's value instead of the code's, so the page, rendered with the sent value, no longer flips when its islands attach (#1904).

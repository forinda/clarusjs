---
"@clarusjs/deploy": patch
---

Disk storage: `list({ limit: 0 })` answers an empty page instead of throwing, and a negative or fractional `limit` is refused with a `RangeError` naming it (#2056).

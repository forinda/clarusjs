---
'clarusjs': patch
---

Removing many rows from a `@for` inside `@transition` no longer takes time that grows with the square of the list (#911). Each leaving row dropped the island's cached slot counts, so the next row walked back over the whole list again; removing half of 1,000 rows spent over half a second there. The counts are now kept for the whole update.

---
"clarusjs": minor
---

A `@for` row the server rendered is wired only once it's needed, when all it has is holes, attributes and handlers for events that bubble, reading only the row and the island's state: when state it reads changes (for `row.id === selected`, only the rows with the old and the new value), when an event starts inside it, or when the list changes. Attaching 10,000 such rows went from 139 ms to 52 ms in Chromium. Other rows are wired at attach, as before. About 266 B gzip, only on pages with a `@for`.

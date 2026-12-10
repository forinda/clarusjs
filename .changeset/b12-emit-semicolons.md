---
'clarusjs': patch
---

A component's script may start with a line beginning with `(` or `[` (an IIFE, `[a, b].forEach(…)`): every statement the compiler writes before it now ends with `;`, so the line is no longer read as a call or an index on the generated line above it (a `TypeError` when the page rendered, or when the island attached). Compiled output gains those semicolons.

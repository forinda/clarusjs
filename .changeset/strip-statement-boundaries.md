---
'clarusjs': patch
---

Type stripping keeps statement boundaries as TypeScript reads them. A type that ends a statement (`n = m as number` followed by a line starting with `(`, `[` or a template string) used to turn into spaces, and the next line then continued the statement (`m(…)`). It now leaves a `;` in its place, in `<script lang="ts">` and in template handlers.

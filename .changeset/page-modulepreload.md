---
"clarusjs": minor
---

A built page lists, in its `<head>`, `<link rel="modulepreload">` for the island loader, for its islands that attach at once and for everything they import (#834). The loader finds islands at run time, so the browser couldn't see their code while it read the page: each level (navigation script, loader, runtime, island, its imports) waited for the one above. Now they download together. Islands with `attach="idle"`, `"visible"` or `"interaction"` aren't listed, and dev pages are unchanged.

---
'@clarusjs/ai': patch
---

The MCP server's `check` and `explain` tools stop a clarusjs run after ten minutes and say so, instead of waiting on it indefinitely. The processes the run started (check's TypeScript) are stopped with it, and the server answers other requests while a run is going.

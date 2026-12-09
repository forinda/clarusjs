---
'@clarusjs/ai': patch
---

The MCP server's `check` and `explain` tools stop a clarusjs run after ten minutes and say so, instead of waiting on it indefinitely. The processes the run started (check's TypeScript) are stopped with it, and the server answers other requests while a run is going.

A run that prints more than 64 MiB is stopped the same way, and a stopped run is reported as stopped, never read as a clean check from what it printed before.

---
'@clarusjs/ai': patch
---

The MCP `explain` tool refuses a `route` that doesn't start with `/`, and passes the route after `--`, so a value such as `--json` or `--root=…` is never read as a flag.

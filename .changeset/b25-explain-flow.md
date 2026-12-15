---
'clarusjs': minor
'@clarusjs/ai': minor
---

New: `clarusjs explain <route> --flow <full|fragment|back|client|endpoint>` traces one navigation to a built route, step by step: where each step runs (browser, host, server), what it is (hook, `handle()`, guard, `load()`, layout load, render, swap, attach, file, endpoint), its file, and its outcome. `--json` prints the trace as `{ route, flow, steps }`. The MCP server's `explain` tool takes the new `flow` and `json` arguments. `explain` now picks the route for a path in the server's order (pages before endpoints, `/users/new` before `/users/[id]`), and ignores a query or `#hash` in the path (#1546).

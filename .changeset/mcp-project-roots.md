---
'@clarusjs/ai': patch
---

The MCP server's `check` and `explain` run only on the server's folder or one of its workspace packages (`pnpm-workspace.yaml` or `package.json` `workspaces`) whose `package.json` lists `clarusjs`, never under `node_modules`: they load the project's `vite.config` and TypeScript, so a vendored, fixture or dependency folder is refused. The `check` tool's description says so.

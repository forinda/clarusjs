# @clarusjs/ai

AI coding tools for [clarusjs](https://github.com/forinda/clarusjs). An MCP server agents use to check their own work:

```sh
npx @clarusjs/ai mcp
```

Tools: `check` (type errors and lint, with the project's clarusjs), `explain` (where a built route's parts run, and with `flow` one navigation to it step by step; with `code`, what an error code from `check` means), `compile` (one component, without a project) and `docs_search` (clarusjs.com). One dependency, commander (the version clarusjs uses), and clarusjs as a peer.

```sh
claude mcp add clarusjs -- npx -y @clarusjs/ai mcp
```

`npx @clarusjs/ai agents` writes the clarusjs section of your `AGENTS.md` (between markers; run it again to update), and `npx @clarusjs/ai skill` installs the clarusjs skill for Claude Code (`.claude/skills/clarusjs/SKILL.md`).

See the [AI coding guide](https://clarusjs.com/guide/ai-coding). MIT licensed.

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).

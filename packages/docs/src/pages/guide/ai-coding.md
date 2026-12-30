---
title: "AI coding"
group: "Tooling"
order: 5
description: "Build clarusjs apps with AI agents: an MCP server that checks their work, compiles components and searches these docs."
---

# AI coding

Agents write better clarusjs when they know its conventions and can check what they wrote. `@clarusjs/ai` gives them both: the conventions as an `AGENTS.md` section and a skill, and an MCP server with the same checks you run, so an agent fixes its own type errors and lint findings before it says it's done.

## Set up a project

```sh
npx @clarusjs/ai agents   # the clarusjs section of AGENTS.md
npx @clarusjs/ai skill    # the clarusjs skill, for Claude Code
claude mcp add clarusjs -- npx -y @clarusjs/ai mcp   # the MCP server (Cursor, VS Code: below)
```

| Tool | What the agent gets | When it reads it |
|---|---|---|
| [AGENTS.md](#agentsmd) | where things go, the syntax, islands and state, the check loop | at the start of every session |
| [The skill](#the-skill) | the same, plus the common mistakes and how to fix them | when it works on `.tscl` files |
| [The MCP server](#the-mcp-server) | `check`, `compile`, `explain` and `docs_search` | whenever it wants to check its work |
| [llms.txt](#llmstxt) | these docs, as text | when you point it there |

## The loop

The tools add up to one habit: write, check, fix, until `check` is clean.

1. The agent writes or edits `.tscl` files, following `AGENTS.md` and the skill.
2. It runs `check` (the MCP tool, or `npx clarusjs check`): type errors in templates and scripts, and the [lint rules](/guide/lint), each at `file.tscl:line:col`.
3. It fixes what's reported, using `compile` to see what a component turns into and `docs_search` for syntax it isn't sure of, and checks again. A diagnostic with a code it doesn't understand, it looks up first ([below](#fixing-what-check-reports)).

Make it part of "done" in your own instructions too: CI that runs `clarusjs check --strict` catches what an agent missed.

## Fixing what check reports

Most errors and warnings have a code, and the message already says what to do:

```text
src/pages/index.tscl:1:9 error clarus: <script lang> takes "ts"
   1 | <script lang="js">
     |         ^
     = see clarusjs explain CL0004, or https://clarusjs.com/errors/CL0004
```

When the fix isn't plain from the message, the code's explanation says why the rule exists, with a wrong and a right example. An agent reads it with `npx clarusjs explain CL0004` {since=0.44.2}, or the MCP server's `explain` tool with `code` (`@clarusjs/ai` 0.2.5 or later; `json` gives the fields):

```json
{ "code": "CL0004", "title": "A script is JavaScript or TypeScript", "area": "parse", "url": "https://clarusjs.com/errors/CL0004", "text": "# CL0004: …" }
```

Then it fixes the line (here `<script lang="ts">`) and runs `check` again. `check --json` gives each coded diagnostic's `id` and `url`, and the MCP `check` tool names the code under its line. An error about two places (a name declared twice) has a note naming the other one, and one with a certain fix (a repeated import) says `check --fix` applies it. Every code is listed at [errors](/errors); a code never changes meaning, while a message's wording can.

## The MCP server

```sh
npx @clarusjs/ai mcp
```

It speaks the [Model Context Protocol](https://modelcontextprotocol.io) over stdio, from your project's folder, with these tools:

| Tool | What it does |
|---|---|
| `check` | [Type-checks](/guide/type-checking) and [lints](/guide/lint) the project, with your installed clarusjs: errors and warnings at `file:line:col` |
| `explain` | Where each part of a built route runs: rendering, data, islands and their JavaScript (after `vite build`); with `flow`, one navigation to it step by step ([`--flow`](/reference/cli#tracing-a-navigation)); with `code`, what an error code means ([below](#fixing-what-check-reports)) |
| `compile` | One component, without a project: whether it's an island, its server and client output, warnings and lint findings |
| `docs_search` | The sections of these docs that match a query, with their URLs |

The server tells the agent to run `check` after editing `.tscl` files. `check` and `explain` for a route load the project's `vite.config` and TypeScript (`explain` with a code doesn't), so they run only on the folder the server was started in, or one of its workspace packages that uses clarusjs (matched by `pnpm-workspace.yaml` or `package.json` `workspaces`, with a `package.json` listing `clarusjs`, not under `node_modules`): an agent can't be talked into running a vendored or downloaded folder's config. `docs_search` reads this site's `llms-full.txt` ([what it is](/docs-sites/llms-txt)), fetched once a day and cached in `~/.cache/clarusjs`.

### Claude Code

```sh
claude mcp add clarusjs -- npx -y @clarusjs/ai mcp
```

Or commit it for everyone working on the project:

```json [.mcp.json]
{ "mcpServers": { "clarusjs": { "command": "npx", "args": ["-y", "@clarusjs/ai", "mcp"] } } }
```

### Cursor and VS Code

Cursor reads `.cursor/mcp.json`, with the same `mcpServers` entry. VS Code reads `.vscode/mcp.json`:

```json [.vscode/mcp.json]
{ "servers": { "clarusjs": { "type": "stdio", "command": "npx", "args": ["-y", "@clarusjs/ai", "mcp"] } } }
```

This repository has a `.mcp.json` too: agents working on clarusjs itself check the docs site with it.

## AGENTS.md

Coding agents (Codex, Cursor, Copilot, Claude Code and others) read a project's `AGENTS.md` for its conventions. Write clarusjs's into yours:

```sh
npx @clarusjs/ai agents
```

It covers where things go, a component's syntax, islands and state, and checking the work with `clarusjs check`. It goes between `<!-- clarusjs:start -->` and `<!-- clarusjs:end -->` markers, so the rest of the file stays yours, and running the command again after an upgrade updates only that part. Claude Code reads `CLAUDE.md`: add a line `@AGENTS.md` to it to bring the file in.

This site's own `AGENTS.md` is written this way, and a test fails when it falls behind.

Another file, such as `CLAUDE.md` or a path of your own, takes `--out`; `--out -` prints the section instead:

```sh
npx @clarusjs/ai agents --out CLAUDE.md
```

## The skill

A skill is a set of instructions an agent loads when its task calls for it. The clarusjs skill carries the same conventions as the `AGENTS.md` section, plus the common mistakes: what fails to compile and why, and what compiles but is still wrong, such as changing an array in place.

Install it as a Claude Code project skill:

```sh
npx @clarusjs/ai skill
```

That writes `.claude/skills/clarusjs/SKILL.md`. `--out` puts it elsewhere: a folder gets `SKILL.md` (`--out .agents/skills/clarusjs`), and a path ending in `.md` or `.mdc` is the file itself (`--out .cursor/rules/clarusjs.mdc` for a Cursor rule). Other agents that read the [Agent Skills](https://agentskills.io) format take the same file, published at [/skills/clarusjs/SKILL.md](/skills/clarusjs/SKILL.md). Every example in it is compiled by a test: the wrong ones must fail, the right ones must pass.

## From code

The package's commands are also functions, for scripts and other tools:

| Import | Exports |
|---|---|
| `@clarusjs/ai` | the MCP server (what `npx @clarusjs/ai` starts) |
| `@clarusjs/ai/docs` | `loadDocs(fetch, cacheDir)` (llms-full.txt, cached a day), `sections(text)`, `search(text, query, limit?)`, `DOCS_URL` |
| `@clarusjs/ai/agents` | `writeAgents(root, file?)` (returns `'created'`, `'added'`, `'updated'` or `'unchanged'`), `guidance()`, `section()`, and the `START`/`END` markers |
| `@clarusjs/ai/skill` | `skill()` (SKILL.md's text) and `installSkill(root, out?)` (returns the file written) |

These docs use them in their tests: the site's own `AGENTS.md` must hold the current `guidance()`, and its published SKILL.md must equal `skill()`.

## llms.txt

These docs are also plain text for tools: [llms.txt](/docs-sites/llms-txt) lists every page, and `llms-full.txt` has all of them in one file. Point an agent without the MCP server at `https://clarusjs.com/llms-full.txt`, or add it to a tool's docs sources (Cursor's `@Docs`, for example).

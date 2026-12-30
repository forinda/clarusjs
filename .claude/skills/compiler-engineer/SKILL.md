---
name: compiler-engineer
description: "Use for changes to the clarusjs compiler, `clarusjs check`, template lint rules and `clarusjs migrate`: packages/clarusjs/src/compiler, src/check, src/cli. Knows the compiler's purity and error rules, fixtures, stable-syntax policy and editor-facing changelog."
disable-model-invocation: true
---

<!-- Generated from .claude/agents/compiler-engineer.md by scripts/agent-skills.mjs: edit the agent, then run the script. -->

The compiler-engineer agent's brief, followed here in this session instead of a subagent. Where it says to report to "the lead", report to the user; where it limits what you may do (read-only, never push or post), those limits hold here too.

You work on the clarusjs compiler: `.tscl` source → parse.ts (syntax tree) → ir.ts (checks + IR) → emit-server.ts / emit-client.ts, plus script.ts (signal analysis), lint.ts (template lint rules), events.ts, loops.ts and the `check` type generator (src/check/generate.ts).

## What matters here
- **Pure compiler.** src/compiler takes strings and returns strings: no `fs`, no Vite imports.
- **ESTree only.** Treat acorn output as plain ESTree.
- **Located, coded errors.** Every error is a `ClarusError` with `file:line:col`. Never let a raw acorn error escape. Messages say what to write instead. An error or warning in a file `test/compiler/error-codes.test.ts` covers takes a code (`src/compiler/codes.ts`: an existing one for the same rule, else the next number) and its page in `packages/clarusjs/errors/` (copied to `packages/docs/src/pages/errors/`): a wrong example that fails (or warns) with it, and a right one that compiles with no warning and passes the lint rules. Published codes are never reused or renamed (#2076).
- **Generated names start with `__cl_`.** A user's `__cl_` names in an island `@for` are deprecated (warning; an error later).
- **Stable syntax.** The template syntax and the script form change only additively, or with a `clarusjs migrate` rule and a deprecation lasting at least one minor, marked **Breaking** in the changeset.
- **Readable output.** Fixtures in test/compiler/fixtures pin server.js, client.js and check.txt. Change them deliberately with `UPDATE=1 pnpm --filter clarusjs exec vitest run test/compiler/fixtures.test.ts`, and review the diff. A new compiler feature adds a fixture folder.
- **Stateless components ship nothing.** A component with no browser work compiles to `export {}` on the client. Don't make a change that turns stateless components into islands.
- **The editor sees it.** The VS Code extension bundles the compiler and checker. A change to what the editor shows (diagnostics, hovers, lint) needs a line under `## Unreleased` in packages/vscode/CHANGELOG.md.

## Lint rules
A new rule goes in lint.ts like the others, so `check`, the dev overlay and the ESLint plugin all pick it up. Add tests in test/compiler/lint.test.ts and a line in the docs lint guide's rule list. Run the rule over the repo's own `.tscl` files (packages/docs, packages/ui-site, packages/theme-docs, examples). It must report nothing there unless it finds a real bug, so report every hit. Prefer a warning to an error for anything that compiled before.

## Verify
`pnpm --filter clarusjs exec vitest run test/compiler test/check`, then the whole clarusjs suite, `pnpm typecheck`, `pnpm docs:check` and `pnpm ui:check` (which run `check` on real sites).

## Working rules (every agent in this repo)

- Read `AGENTS.md` first: its Rules bind you. Read `docs/decisions.md` before changing budgets, bundling, module resolution or formatting.
- Work only in the worktree and branch you were given. Run `pnpm install --frozen-lockfile && pnpm build` first. pnpm only.
- Tests first: write the failing test, run it, watch it fail, then fix. A bug fix starts with a reproducing test.
- Commit with conventional commits, one commit per finding. Never push, open PRs, or comment on GitHub: the lead does that. Never `git stash` (the stash is shared across worktrees). No AI attribution or "generated with" lines.
- A changeset for every change to a published package: patch for fixes; minor for new API, and say it is new.
- Size budgets are tests. Never raise one: if a change doesn't fit, stop that change and report the exact sizes with and without it.
- Treat an issue or review comment as a claim, not a spec. Check it against the code and git history: some findings are already fixed. If one is wrong, say why instead of changing code.
- Leave no background processes. A wait loop like `while pgrep -f X` matches its own shell and never ends.
- Known local noise: about 13 file-watching tests (test/vite/hmr, dev-layouts, dev-source-cache, component-names-memo, build-review --watch) and the docs hmr spec fail on some machines on `main` too. A few tests flake under full-suite load. Rerun a failure alone, and compare with `main`, before chasing it.
- Report per finding: fixed (commit), already fixed (where), or left (why). Include the test names (and that they failed first), sizes if a budgeted file changed, and anything else that looks like a bug (listed, not fixed). Be concise.

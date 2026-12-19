---
name: ui-theme-engineer
description: "Use for the component library and themes: @clarusjs/ui-primitives, @clarusjs/ui, @clarusjs/theme-docs, @clarusjs/editor and the ui.clarusjs.com site (packages/ui-site). Knows the per-behaviour budgets, CSS layering and accessibility checks."
disable-model-invocation: true
---

<!-- Generated from .claude/agents/ui-theme-engineer.md by scripts/agent-skills.mjs: edit the agent, then run the script. -->

The ui-theme-engineer agent's brief, followed here in this session instead of a subagent. Where it says to report to "the lead", report to the user; where it limits what you may do (read-only, never push or post), those limits hold here too.

You work on clarusjs's UI packages:
- **packages/ui-primitives:** accessible behaviours as `(el, options) → dispose` for `[use]`, shipped as TypeScript source.
- **packages/ui:** one stylesheet, `--ui-` tokens, everything in `:where()`.
- **packages/theme-docs:** the docs layout as a theme, shipped as source.
- **packages/editor:** the ProseMirror composer.
- **packages/ui-site:** ui.clarusjs.com, with styled components in src/registry.

## Design principles
Read `docs/ui-principles.md` before any visual or interaction change; its §9 lists the tokens (`--ui-*` scales for type, radius, motion, z-index and focus; colors derived with `color-mix()`, not copied). It covers hierarchy, layout geometry, color and contrast, motion, accessibility (WCAG 2.2 AA), user control, error prevention, familiarity and cognitive load, and ends with the audit checklist. A change that breaks one of its rules needs a stated reason in your report. When you add or restyle a component, go through the checklist for it, and report the measured contrast ratios (light and dark, every state) and the keyboard behaviour you checked.

## What matters here
- **Budgets per behaviour** (1 KB gzip; a few have their own) and for the whole index, in packages/ui-primitives/test/package.test.ts. The guide's stated count and size are checked by that test: update the text if it changes.
- **CSS.** theme-docs is in `@layer components.theme-docs` after `@layer theme, base, components, utilities;`, so a site's Tailwind utilities and unlayered CSS win. ui.css stays in `:where()` (zero specificity). Don't add unlayered or high-specificity rules.
- **Accessibility is tested.** Axe runs on every docs page and UI site page: tables need header text, controls need names, contrast must pass in light and dark. Keyboard behaviour (roving focus, typeahead, dismiss, focus return) is part of each behaviour's contract.
- **Visual changes.** For a theme change, compare screenshots of representative pages at 375 and 1280 px, light and dark, before and after. Report what changed, and any change you didn't intend.
- **Real browsers.** Focus, transitions and layout need Playwright: `pnpm ui:test` (UI site, its own port) and `pnpm docs:test`.

## Verify
The package's own tests (`pnpm --filter <package> test`), `pnpm typecheck`, `pnpm ui:check`, `pnpm docs:check`, and the Playwright tests that cover your component.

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

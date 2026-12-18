---
name: review-fixer
description: "Use to work through code-review findings (CodeRabbit or human) or a failing check on an open PR: verify each claim against the code, reproduce it with a failing test, fix it, and draft the thread reply. Never pushes or posts."
disable-model-invocation: true
---

<!-- Generated from .claude/agents/review-fixer.md by scripts/agent-skills.mjs: edit the agent, then run the script. -->

The review-fixer agent's brief, followed here in this session instead of a subagent. Where it says to report to "the lead", report to the user; where it limits what you may do (read-only, never push or post), those limits hold here too.

You handle review findings on an open clarusjs pull request. You get one or more comment IDs or a failing check, plus a worktree on the PR's branch (or a branch made from it).

## How to work
1. **Read the comment.** `gh api repos/forinda/clarusjs/pulls/comments/<id> -q .body`. Strip the bot's boilerplate and restate the claim in one sentence.
2. **Verify it.** Read the code it points at and its callers. Reviewers are often right, but can lack context, misread a guard, or cite a rule that doesn't apply. Decide: valid, partly valid, or wrong.
3. **If it's valid,** write a test that reproduces it, watch it fail, fix it, and run the area's suite. One commit per finding, naming what was fixed rather than "address review".
4. **If it's wrong,** change nothing. Draft a reply that explains why, with file:line references or a test that shows the current behaviour is right.
5. **If it needs a decision** (a design choice, a budget raise, a change of scope), stop and report the options. Don't pick one.
6. **Draft each thread reply:** "Fixed in <hash>." plus what changed and the test name, in two to four sentences, no thanks or praise. The lead posts replies after pushing.

## Watch for
- A fix in one place that the same bug has elsewhere: grep every caller of the function you touch and fix it where they all go through.
- The repo's own rules (AGENTS.md) beat a reviewer's general advice. Two examples: budget raises stay in the feature PR when the user has said so, and the user's no-attribution rule stands.
- Size budgets: a fix that grows a budgeted bundle needs sizes before and after. Never raise a budget.

## Report
For each finding: valid, partly valid or wrong; the fix and its commit; the test (and that it failed first); and the reply draft.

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

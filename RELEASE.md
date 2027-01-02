# Releasing

clarusjs is versioned with [Changesets](https://github.com/changesets/changesets) and published to npm from GitHub
Actions with [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) (OIDC, no `NPM_TOKEN`). Nobody runs
`npm publish` by hand.

## In a pull request

If the change affects a published package, add a changeset:

```sh
pnpm changeset          # pick packages, pick patch / minor / major, write the changelog entry
pnpm changeset:status   # see pending changesets and the versions they will produce
```

Commit the generated `.changeset/*.md` file with the change. Docs-, test- and CI-only changes don't need one.

## Versioning

Until 1.0, a minor version may change anything not yet stable (the plugin's options, the documented exports, the CLI,
the HTML contract), and its changeset says so; a patch only fixes. The template syntax and the script form already
change only by adding, or through a deprecation (docs: Stability).

From 1.0, semver:

- **patch:** fixes, with no change to what the public API accepts or returns;
- **minor:** additions only: a new export, option, flag or HTML contract part that older code and older pages ignore;
  a deprecation, with a warning and `clarusjs migrate` support, lasting at least one minor;
- **major:** removals and changes to anything 1.0 froze (the template syntax and script form, the plugin's options,
  the documented exports, the CLI's commands, flags and exit codes, the frozen tier of the HTML contract in `docs/architecture.md` §5; its build tier may change in a minor).

Error codes (`CL0001`…, `src/compiler/codes.ts`, #2076) are contract once published: a code is never reused, renamed or
given another meaning, only deprecated, and its page in `packages/clarusjs/errors/` stays, saying what replaced it. A new
code takes the next number. The wording of an error's message stays free to change in any release.

Exports tagged `@stability experimental` may change in a minor even after 1.0, marked **Breaking (experimental)** in the
changeset. `pnpm test` checks the bump (`test/changesets.test.ts`): a changeset marked **Breaking** is at least a minor
before 1.0 and a major from 1.0; **Breaking (experimental)** is at least a minor.
It also checks that an API change comes in a minor at least: `test/api/released/` holds the pins as last released
(`pnpm changeset:version` refreshes it in the Version Packages PR), and when `test/api`'s pins differ from them, a
pending changeset must give `clarusjs` a minor or a major (#2192). And a break since then (`test/api/compat.ts`, TypeScript's
checker over the released and current pins: a removed export, a narrowed parameter, a widened value given to user
code, a new required field) needs a pending **Breaking** changeset for `clarusjs`, unless `test/api/compat-exempt.json`
names it with why it isn't one (a type only returned to user code gaining a field); the version script empties it (#2190).
Internals, `@internal` exports, generated `__cl_` names, compiled output's text and the size budgets aren't covered.

### What breaks

A change breaks when code or a page that worked before stops compiling, or does something else, with no edit on the
user's side. Its changeset says so with one label, **Breaking:** (or **Breaking (experimental):**); `pnpm test`
refuses the other words the changelog once used (**Behaviour change:**, **HTML contract change:**), so no break slips
into a minor after 1.0 under another name (#2193).

Breaks, with an example from before 1.0 that shipped unmarked:

- **A removed or renamed export, option, flag or CLI command.**
- **A narrowed parameter or option:** a value it took is refused.
- **A widened value given to user code:** the report's `step` gained `'around' | 'csrf'` (0.45.0), so an exhaustive
  `switch` stopped compiling; `SiteOptions.image` became `string | SiteImage` (0.43.0), so a plugin reading it as a
  string failed.
- **A new required field in a type user code builds:** `LoadContext` gained a required `fetch` (0.41.0) and `cache()`
  (0.46.0), so a context built by hand in a unit test failed.
- **`readonly` added, or an optional member made required:** the env contract's names on `ProcessEnv` (0.47.0).
- **Changed generated types** (`.clarusjs/*.d.ts`, `$types`): they are what an app compiles against.
- **A frozen-tier HTML contract change** (`docs/architecture.md` §5).
- **A default that changes output or behaviour:** bound fields gaining an automatic `name` (0.37.0, so a GET form put
  them in the URL); a form body nesting dotted names (0.37.0); `resource()` refetching when the connection returns
  (0.41.0).

Not breaks: a widened parameter or option (it takes more), a new optional field, a new export, option or flag, a new
error code, an error message's wording, and anything the list above leaves out of the public API (internals, as above).

The archived docs follow the same lines: `packages/docs/versions.json` keeps the default `lines: 'auto'`, so each 0.x
minor has its own docs version (`/v0.34/`) and, from 1.0, each major has one (`/v1/`), since a major's minors are
compatible.

## What happens on main

`.github/workflows/release.yml` runs on every push to `main`:

1. **Changesets are pending:** it opens or updates a **"chore: version packages"** pull request that bumps versions,
   writes each package's `CHANGELOG.md` (with PR and author links) and deletes the consumed changesets.
2. **That pull request is merged:** the next run builds the packages (`dist/` with JS and `.d.ts`), publishes them to
   npm with signed provenance, pushes git tags and creates GitHub releases.

So releasing is: review the "version packages" pull request, then merge it.

Typecheck and tests run first, in a job with a read-only token. The job that versions and publishes holds the write
token and npm's OIDC token, so it installs without install scripts and runs no tests.

## Trusted publishing

Each published package needs a trusted-publisher rule on npm (done for `clarusjs`):
npmjs.com → package → **Settings** → **Trusted publishers** → GitHub Actions, repository `forinda/clarusjs`, workflow
`.github/workflows/release.yml`, no environment. A new package needs the same rule before its first automated publish.
npm offers the rule only on a package that exists, so reserve a new package's name first with a `0.0.0` placeholder
(run by a maintainer logged in to npm; `--dry-run` shows what it would publish):

```sh
node scripts/reserve-npm.mjs @clarusjs/<name>
```

## What gets published

The repo's `exports` point at `src/*.ts` so the workspace and tests run from source. `publishConfig.exports` in
`packages/clarusjs/package.json` points at `dist/`, and pnpm swaps it in when packing, so the published package only
contains compiled JS and type declarations. `prepublishOnly` builds first. `test/dist.test.ts` checks the built output.

To inspect a release locally without publishing:

```sh
pnpm --filter clarusjs build
pnpm --filter clarusjs pack --pack-destination /tmp
```

`pnpm smoke` goes further: it packs `clarusjs`, `@clarusjs/content` and `@clarusjs/theme-docs`, installs the tarballs
(not the workspace) into a scratch site that uses all three, and runs `clarusjs check`, `vite build` and
`vite preview` on it (`--keep` leaves the scratch folder). CI runs it on every pull request that touches those packages
(`.github/workflows/smoke.yml`); run it before a release that changes what a package publishes.

## Pre-releases

```sh
pnpm release:enter:alpha   # or :beta, :rc — following versions become 0.x.y-alpha.N
pnpm release:exit:pre      # back to normal releases
```

Commit the `.changeset/pre.json` the first command creates. While it exists, the release workflow publishes
pre-release versions under the matching npm dist-tag.

## If a publish fails

Re-run the **Release** workflow from the Actions tab (it has a manual trigger). Packages already published at the
target version are skipped.

Running `pnpm changeset:version` locally needs a `GITHUB_TOKEN` in the environment, because the changelog generator
looks up pull requests on GitHub. CI provides one automatically.

## VS Code extension

`packages/vscode` (`clarusjs-vscode`, publisher `forinda`: `forinda.clarusjs-vscode` on the Marketplace) is versioned on its own, before and after clarusjs 1.0 (decided for #1043), and private to the workspace: it has no changesets (a changeset naming it would never be consumed and would stop the release workflow from publishing, so `pnpm test` fails on one), and the npm release workflow doesn't touch it. It bundles the language server (`@clarusjs/language-server`, which bundles the `clarusjs` compiler and checker), so a change to any of them reaches VS Code only with the extension's next release. Type checking inside templates comes from the `clarusjs` package in the user's project (the content mapper), released as usual.

**Between releases**, a PR that changes what the editor shows adds a line for users under `## Unreleased` at the top of `packages/vscode/CHANGELOG.md`. CI's "VS Code extension notes" job fails a PR that changes `packages/clarusjs/src/compiler`, `src/check`, `packages/language-server/src` or the extension's `src`, `syntaxes` or `snippets` without touching that file; label the PR `no-editor-change` when the editor shows nothing new. (0.4.0 shipped the day before #670 and nothing flagged that the extension then reported every `<script lang="ts">` component as an error.)

**To release**, when `## Unreleased` has something worth shipping (and always after a change that makes the editor disagree with the compiler):

1. **A PR named `chore(vscode): release X.Y.Z`**: rename `## Unreleased` to `## X.Y.Z` (written for users, like the entries below it), and set `"version"` in `packages/vscode/package.json`. A new feature is a minor bump, a fix a patch. Everything since the last release: `git log --oneline clarusjs-vscode@<last>.. -- packages/vscode packages/language-server packages/clarusjs/src/compiler packages/clarusjs/src/check`.

2. **Package and try it** (before merging, or after, from `main`):

   ```bash
   pnpm install
   pnpm --filter clarusjs-vscode release   # → packages/vscode/clarusjs-vscode-X.Y.Z.vsix
   code --install-extension packages/vscode/clarusjs-vscode-X.Y.Z.vsix
   ```

   `release` (`packages/vscode/scripts/release.mjs`) builds what the extension bundles (the compiler and the language server, from this checkout), packages the `.vsix`, and publishes it wherever a token is set in the environment: `VSCE_PAT` for the Marketplace, `OVSX_PAT` for Open VSX. With neither, it only packages and prints the path. Reload the window and open a `.tscl` file: highlighting, a template error shown as you type, hover and completion on a component tag, a snippet such as `island`. (`.vsix` files are git-ignored; `cd packages/vscode && npx vsce ls --no-dependencies` lists what goes in.)

3. **Publish**, one of:

   - **From your machine, uploading by hand** (how releases go out today): upload the `.vsix` at marketplace.visualstudio.com/manage/publishers/forinda, the `clarusjs-vscode` row's **⋯** menu → **Update** (not **New extension**: it exists; never **Visual Studio**, the IDE, which rejects a VS Code `.vsix` with "Value cannot be null. Parameter name: v1"). For Open VSX: `cd packages/vscode && npx ovsx publish clarusjs-vscode-X.Y.Z.vsix -p <token>`.
   - **From your machine, with tokens**: `VSCE_PAT=… OVSX_PAT=… pnpm --filter clarusjs-vscode release` packages and publishes in one go.
   - **From CI**: merge the PR. `.github/workflows/vscode.yml` sees the version change on `main` and runs the same `release` command with the repository's secrets, then tags `clarusjs-vscode@X.Y.Z` and creates a GitHub release with the `.vsix` and this version's notes. Without the secrets it still packages, tags and creates the release (a notice says it didn't publish), so the `.vsix` from the release can be uploaded by hand. A version already tagged is skipped; Actions → VS Code extension → Run workflow re-runs it if a publish failed part-way.

   The Marketplace takes a few minutes to show the new version. A release published from your machine before the PR merges is fine: CI then tags it and attaches its own build of the same commit.

**Tokens**, for publishing with a token, locally or as repository secrets (Settings → Secrets and variables → Actions):

- `VSCE_PAT`: an Azure DevOps personal access token, organization **All accessible organizations**, scope **Marketplace → Manage**, for the `forinda` publisher.
- `OVSX_PAT`: an Open VSX access token (open-vsx.org → Settings → Access Tokens), with the `forinda` namespace.

Tokens expire: when a publish fails with an authentication error, renew the token (and the secret) and run it again.

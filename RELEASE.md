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

`packages/vscode` (`clarusjs-vscode`, publisher `forinda`: `forinda.clarusjs-vscode` on the Marketplace) is private to the workspace: it has no changesets (a changeset naming it would never be consumed and would stop the release workflow from publishing, so `pnpm test` fails on one), and the npm release workflow doesn't touch it. It bundles the language server (`@clarusjs/language-server`, which bundles the `clarusjs` compiler and checker), so a change to any of them reaches VS Code only with the extension's next release. Type checking inside templates comes from the `clarusjs` package in the user's project (the content mapper), released as usual.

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

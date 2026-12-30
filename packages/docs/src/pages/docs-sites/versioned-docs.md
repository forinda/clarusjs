---
title: "Versioned docs"
group: "Versions"
order: 1
description: "Keep every released version's docs online under /v1/ or /v0.19/, built from release tags: version menu, banner, releasing, retiring, and hosting them."
---

# Versioned docs {since=0.21.0}

<p class="td-lead">People on an older release need the docs for that release. With the docs theme, each released line keeps its docs at its own path (<code>/v1/</code>, or <code>/v0.19/</code> before 1.0), built once from its release tag and never touched again. The live docs stay at the root for the latest release.</p>

This site does it: open the version menu at the top of the sidebar.

## What readers get

- **A version menu** at the top of the sidebar: the live version, each archived one, and links of your own (release notes). Each version's link goes to **the same page** in that version.
- **A banner** on every archived page: "You're reading the docs for my-lib 0.19. Same page in the latest docs".
- **Search engines see one copy.** Archived pages are `noindex`, and their canonical link is the same page in the latest docs, so results lead to the current docs.
- **Each version is its own site.** Moving between versions loads the page; moving within one keeps [fragment navigation](/guide/fragment-navigation).
- **Old links keep working.** A page that didn't exist in an old version gets that version's own 404 page. A version you take down can redirect to the latest docs instead of disappearing.

## How it works

`clarusjs-docs-versions` is a command of the docs theme: `@clarusjs/theme-docs` installs it with the theme, as a `bin` in its `package.json` (its code is the theme's `src/versions-cli.js`), so there is nothing else to install. Like any package's command it isn't on your shell's `PATH`: run it from the docs site's folder (where `versions.json` is) with `pnpm exec` or `npx`, as the commands below do, or from a script in your `package.json`.

An archive is the docs as they were at a release, built under the version's path and packed as `docs-v0.19.tar.gz`:

1. `clarusjs-docs-versions snapshot` checks out the release tag in a temporary git worktree, installs and builds the docs there under `--base /v0.19/`, marks every page (the banner, canonical link and `noindex`), checks that no link leaves `/v0.19/`, and packs the result.
2. You keep the archive somewhere it can be downloaded: by default, attached to the release on GitHub.
3. Each deploy builds the live docs as usual, then `clarusjs-docs-versions fetch` downloads the archives listed in `versions.json` and unpacks each one into the built site, at `dist/client/v0.19/`.

Old versions are never rebuilt. A change to your build, your theme or clarusjs can't break them, and a deploy costs one download per version.

```mermaid
flowchart LR
  tag["release tag<br>v0.19.1"] -- snapshot --> archive["docs-v0.19.tar.gz<br>(GitHub release)"]
  build["live docs<br>vite build"] --> site["dist/client"]
  archive -- fetch --> site
  site --> host["your host"]
```

## Before you start

- **Your releases are git tags**, one per version (`v1.2.3`, or `my-lib@1.2.3` in a monorepo). The command reads them to know which versions exist.
- **Your docs build under a base path.** Try it: `vite build --base /v9/` and check that links stay under `/v9/` (see [A site under a path](/guide/deploy#a-site-under-a-path)). Releases whose docs don't are skipped with `from` (below): the command refuses an archive with links that leave it, so an old release can't send readers into the wrong version.
- **The docs site uses the [docs theme](/docs-sites/docs-theme)** (`@clarusjs/theme-docs` 0.8 or later), which draws the menu.
- **Where the command runs:** Node 22.12 or later, `git` and `tar` (every CI image has them), and the [GitHub CLI](https://cli.github.com) (`gh`) to attach archives to releases.

## Setting it up

### 1. versions.json

Next to the docs site's `vite.config.ts`, add `versions.json`. It holds the settings, and the list of archived versions the command fills in:

```json [versions.json]
{
  "tag": "v{version}",
  "from": "1.0.0",
  "name": "my-lib",
  "versions": []
}
```

| Field | What | Default |
|---|---|---|
| `tag` | How releases are tagged; `{version}` is the version number | `v{version}` |
| `from` | The first release to archive. Earlier ones are left out | every release |
| `lines` | How releases group into versions: `"auto"`, `"major"` or `"minor"` (see [Choosing versions](#choosing-versions)) | `"auto"` |
| `minors` | With major lines: the newest major's latest minors as versions of their own | `0` |
| `keep` | Serve at most this many archived versions, newest first; older ones are retired | all |
| `name` | Your project's name, for the banner ("the docs for my-lib 1.4") | "version" |
| `download` | Where archives download from, with `{tag}` and `{asset}` | your repository's GitHub releases, from `package.json`'s `repository` |
| `out` | The built site, from the docs folder | `dist/client` |
| `install` | The install command, run at the repository's root | from your lockfile: `pnpm install --frozen-lockfile`, `npm ci`, `yarn install --immutable`, `bun install --frozen-lockfile` |
| `build` | The build command, run in the docs folder; each `{base}` is the version's path | `pnpm run build --base {base}` (or `npm run build -- --base {base}`, …) |
| `versions` | The archived versions, newest first: `{ "version": "1", "tag": "v1.4.2" }`, `"retired": true` for one taken down, and `build` and `out` for one built differently (see [Releases built by another tool](#releases-built-by-another-tool)) | `[]` |
| `latest` | The newest release. `snapshot --missing --upload` writes it, so deploys can apply `minors` and `keep` without git tags | written for you |

Which versions get archived: one per **line**, its latest patch. By default, before 1.0 a line is a minor (`0.19`), from 1.0 a major (`1`). The newest release's line is the live docs, so it isn't archived until the next line comes out. [Choosing versions](#choosing-versions) changes that.

Add `.versions/` (the command's working folder) to `.gitignore`.

### 2. The theme

Turn the menu on in `themeDocs()`, with how the live version shows and any links of your own:

```ts [vite.config.ts]
import { themeDocs } from '@clarusjs/theme-docs/vite.js'
import pkg from '../my-lib/package.json' with { type: 'json' }

export default defineConfig({
  plugins: [
    themeDocs({
      versions: { current: `v${pkg.version}`, links: [{ label: 'Release notes', href: '/releases' }] },
    }),
    clarusjs({ /* … */ }),
  ],
})
```

Then pass the menu's data to the theme, next to your pages:

```ts [src/nav.ts]
import pages from 'virtual:theme-docs/pages'
import versions from 'virtual:theme-docs/versions'

export const theme: ThemeConfig = {
  // …
  versions,
}
```

With `versions` in the theme config, the theme:

- draws the version menu at the top of the sidebar (and in the phone drawer);
- adds a small script to every page's `<head>` so links into an archived version load the page;
- leaves the archived paths out of the [build's link check](/reference/vite-plugin#links): those pages are added after the build.

### 3. The first archive

From the docs folder, archive the releases you already have:

::: code-group sdk
```sh [pnpm]
pnpm exec clarusjs-docs-versions snapshot --missing --upload
```
```sh [npm]
npx clarusjs-docs-versions snapshot --missing --upload
```
:::

For each line not archived yet, this builds the docs from its latest tag, attaches `docs-v<version>.tar.gz` to that release with `gh`, and adds it to `versions.json`. Commit `versions.json`.

To try one release first, without uploading anything: `clarusjs-docs-versions snapshot v1.4.2` writes `.versions/docs-v1.tar.gz`. To look at it, list it in `versions.json` by hand (`{ "version": "1", "tag": "v1.4.2" }`: `fetch` only unpacks listed versions), build, run `fetch --from .versions` and `vite preview`. Take the entry out again if you don't upload the archive.

If a release's docs have links that leave its path, the command stops and names a few:

```text
clarusjs-docs-versions: v0.9.0: 214 links leave /v0.9/, so its docs don't build under a base; archive later releases ("from" in versions.json). E.g.
  guide/index.html: /guide/install
```

Set `from` to the first release that builds under a base, or fix those links in a patch release of that line and archive that.

### Releases built by another tool

If older releases' docs were built differently (with another generator, say), give their entries their own `build` and `out`; the others use the file's. List the entry, then snapshot its tag:

```json [versions.json]
{
  "versions": [
    { "version": "1", "tag": "v1.4.2", "build": "npx vitepress build --base {base}", "out": ".vitepress/dist" }
  ]
}
```

::: code-group sdk
```sh [pnpm]
pnpm exec clarusjs-docs-versions snapshot v1.4.2 --upload
```
```sh [npm]
npx clarusjs-docs-versions snapshot v1.4.2 --upload
```
:::

`snapshot --missing` skips listed versions, so snapshot these one tag at a time. The upload keeps the entry's `build` and `out`.

Their pages are marked like the others: a `robots` meta of their own gives way to `noindex`, a canonical link to `x.html` or `x/index.html` points at the latest docs' `x`, and the banner's link loads the page even where the old site's router handles link clicks (it has `target="_self"`, which VitePress's router leaves alone).

### 4. Deploying

After the build, add the archives to it:

::: code-group sdk
```sh [pnpm]
pnpm exec vite build && pnpm exec clarusjs-docs-versions fetch
```
```sh [npm]
npx vite build && npx clarusjs-docs-versions fetch
```
:::

`fetch` downloads each archive in `versions.json`, unpacks it into the built site at `v<version>/`, and writes the host rules for each version's 404 page and for retired versions (see [Hosting](#hosting)). The version menu links each page to the same page in every version; where a version doesn't have that page (it was added later), `fetch` points the link at that version's home instead. An archive's own menu was built when it was the latest; `fetch` brings it up to date on each deploy, with every version archived since and "latest" pointing at the live docs. Use it as your host's build command, or in your CI before uploading.

`--from <folder>` uses archives already on disk instead of downloading them (`--from .versions` after a `snapshot`, to look at the result with `vite preview`).

## Choosing versions

Three settings decide which versions exist and how many stay online. The command applies them when it archives, and each deploy applies them again from `versions.json`, so changing one takes effect on the next deploy.

**`lines`: what a version is.**

| `lines` | Versions | For |
|---|---|---|
| `"auto"` (default) | `0.18`, `0.19` before 1.0; `1`, `2` from 1.0 | most projects: before 1.0 minors break things, after it majors do |
| `"major"` | `1`, `2`, `3` (and `0` for every 0.x release) | projects where minors never break anything |
| `"minor"` | `1.4`, `1.5`, `2.0` | projects where people stay on a minor (long-term support lines) |

**`minors`: a major, and its recent minors.** Majors for the past, plus the last few minors of the current major, for people who haven't upgraded yet:

```json [versions.json]
{ "lines": "major", "minors": 2 }
```

While 2.5 is live, that keeps `v2.4`, `v2.3`, `v1` (and earlier majors). When 2.6 ships, `v2.5` is archived and `v2.3` is retired. When 3.0 ships, `v2` is archived (2.6's docs), and `v2.5` and `v2.4` are retired: their pages redirect to the same page in `/v2/`, not to the latest docs.

**`keep`: how many.** At most `keep` archived versions are served, newest first. Older ones are retired (they leave the menu and redirect to the latest docs) but stay listed, so raising `keep` brings them back on the next deploy:

```json [versions.json]
{ "keep": 5 }
```

To see what a deploy will serve, run `list` in the docs folder:

```text
$ npx clarusjs-docs-versions list
live: 2.5.1
v2.4      v2.4.2                   served
v2.3      v2.3.0                   served
v2.2      v2.2.3                   retired (by lines, minors or keep), redirects to the latest docs
v1        v1.9.0                   served
```

### Listing versions

The menu lists the live version, then each served archive, newest first. With many versions, cap the menu and link a page that lists them all:

```ts [vite.config.ts]
themeDocs({
  versions: { current: `v${pkg.version}`, menu: 5, all: '/versions' },
})
```

`menu: 5` shows the five newest archives; `all` adds an "All versions" row linking that page. Make the page with the theme's `version-list.tscl`, a table of every version and the release it was built from:

```tscl [src/pages/versions.tscl]
@import docsLayout from '~/layouts/docs.tscl'
@import versionList from '@clarusjs/theme-docs/version-list.tscl'
<script lang="ts">
  import versions from 'virtual:theme-docs/versions'
</script>

<docs-layout [title]="'All versions'" [path]="'/versions'">
  <h1>All versions</h1>
  @if (versions) {<version-list [versions]="versions" />}
</docs-layout>
```

This site has one: [All versions](/versions).

## Releasing

Each time a new line comes out (1.5 after 1.4, or 2.0), archive the previous one: `snapshot --missing --upload` does it, and does nothing for a patch. Run it after publishing, then commit `versions.json`.

In GitHub Actions, after the step that publishes and tags. It needs the tags (`fetch-depth: 0`) and permission to edit releases and open a pull request:

```yaml [.github/workflows/release.yml]
permissions:
  contents: write
  pull-requests: write
steps:
  - uses: actions/checkout@v4
    with:
      fetch-depth: 0
  # … install, build, publish and tag …
  - name: Archive the previous docs version
    working-directory: docs
    run: |
      npx clarusjs-docs-versions snapshot --missing --upload
      git diff --quiet -- versions.json && exit 0
      git config user.name 'github-actions[bot]'
      git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
      git switch -c docs/archive-${{ github.sha }}
      git commit -m 'docs: archive the previous version' -- versions.json
      git push origin HEAD
      gh pr create --fill --base main
    env:
      GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

Merging that pull request deploys the docs with the new archive. Any other CI works the same way: `snapshot --missing`, upload the archives where `download` points, commit `versions.json`.

## Retiring a version

Retiring happens on its own with `minors` and `keep` ([Choosing versions](#choosing-versions)). To take a particular version down, mark it retired in `versions.json`:

```json [versions.json]
{ "version": "0.19", "tag": "v0.19.1", "retired": true }
```

On the next deploy it's no longer served or in the menu, and `/v0.19/…` redirects (301) to the same page in the latest docs, so links elsewhere and search results still land somewhere useful. `snapshot --missing` won't archive it again.

To delete it completely, remove its entry and its archive (`gh release delete-asset v0.19.1 docs-v0.19.tar.gz`). Its URLs then answer 404.

## Hosting

The archived pages are plain files in your built site, so every static host serves them. Two things depend on the host, and both only matter for edge cases:

- **Each version's own 404 page**, for a page that didn't exist yet in that version. Without it, such a page gets your site's 404 page: still a 404, with the latest docs' header.
- **Redirects for retired versions.** Without them, a retired version's pages answer 404.

`fetch` writes both as `_redirects` lines, which Netlify and Cloudflare Pages read; on Vercel it writes them into Vercel's own config. Elsewhere, add them to your server's config as below.

| Host | Archived pages | Version 404 pages | Retired redirects |
|---|---|---|---|
| Netlify | yes | yes (`_redirects`) | yes (`_redirects`) |
| Cloudflare Pages | yes | yes (`_redirects`) | yes (`_redirects`) |
| Vercel (`vercel()`) | yes | yes | yes |
| GitHub Pages, S3 and other plain file hosts | yes | no: the site's 404 | no |
| nginx, Caddy, Apache | yes | with the config below | with the config below |
| Node (`clarusjs serve`), Docker | yes | no: the site's 404 | no: put nginx or Caddy in front |

### Netlify

The build command builds, then fetches:

```toml [netlify.toml]
[build]
  command = "npm run build && npx clarusjs-docs-versions fetch"
  publish = "dist/client"
```

In a monorepo, run both in the docs package: `pnpm --filter docs build && pnpm --filter docs exec clarusjs-docs-versions fetch`.

### Cloudflare Pages

Set the build command to `npm run build && npx clarusjs-docs-versions fetch`, and the output directory to `dist/client`. Pages reads the `_redirects` lines.

### Vercel

With [`vercel()`](/guide/deploy#vercel) from `@clarusjs/deploy` in `plugins`, the build writes `.vercel/output`. Run `fetch` after it, in the same build command (`npm run build && npx clarusjs-docs-versions fetch`): it finds `.vercel/output`, unpacks the archives into it, and adds their routes to `.vercel/output/config.json`.

### GitHub Pages and other file hosts

Run `fetch` in the workflow, after the build and before uploading `dist/client`:

```yaml [.github/workflows/pages.yml]
- run: npm run build -- --base /my-lib/ && npx clarusjs-docs-versions fetch --base /my-lib/
- uses: actions/upload-pages-artifact@v3
  with:
    path: dist/client
```

GitHub Pages has no per-path 404 pages or redirects: missing pages in an old version show your site's 404, and a retired version's pages answer 404.

### nginx

Serve the folder [as any clarusjs site](/guide/deploy#any-static-host), and add a location for archived versions: a missing page under `/v<version>/` gets that version's own 404 page. One `rewrite` per retired version:

```nginx [nginx.conf]
server {
  root /srv/my-docs/dist/client;
  location / {
    try_files $uri $uri/index.html =404;
  }
  error_page 404 /404.html;

  # Versioned docs: each archived version's own 404 page
  location ~ ^/(?<version>v\d+(?:\.\d+)?)/ {
    try_files $uri $uri/index.html =404;
    error_page 404 /$version/404.html;
  }
  # A retired version: to the same page in the latest docs
  rewrite ^/v0\.18/(.*)$ /$1 permanent;
}
```

### Caddy

`map` picks the 404 page by path, and one `redir` per retired version:

```caddy [Caddyfile]
docs.example.com {
  root * /srv/my-docs/dist/client
  # A retired version: to the same page in the latest docs
  @retired path_regexp retired ^/v0\.18/(.*)$
  redir @retired /{re.retired.1} permanent
  try_files {path} {path}/index.html
  file_server
  # A missing page under /v<version>/ gets that version's own 404 page
  map {path} {not_found} {
    ~^/(v\d+(?:\.\d+)?)/ "/${1}/404.html"
    default /404.html
  }
  handle_errors 404 {
    rewrite * {not_found}
    file_server
  }
}
```

The capture has to go through `map`: inside `handle_errors`, a `path_regexp` matcher matches but its `{re.…}` placeholders stay empty.

### Apache

Apache's `ErrorDocument` can't take a value from the path, so each archived version gets an `<If>` block. Add one when you archive a version:

```apache [site.conf]
<Directory "/srv/my-docs/dist/client">
  Require all granted
  DirectoryIndex index.html
  # Serve /guide/lists itself, not a redirect to /guide/lists/
  DirectorySlash Off
  RewriteEngine On
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME}/index.html -f
  RewriteRule ^(.+?)/?$ $1/index.html [L]
</Directory>
ErrorDocument 404 /404.html
# Each archived version's own 404 page (one block per version)
<If "%{REQUEST_URI} =~ m#^/v0\.19/#">
  ErrorDocument 404 /v0.19/404.html
</If>
# A retired version: to the same page in the latest docs
RedirectMatch 301 ^/v0\.18/(.*)$ /$1
```

### Node and Docker

[`clarusjs serve`](/guide/deploy#node) serves the archived versions with the rest of the site (fetch before building the image, or in its build stage). It doesn't read `_redirects`, so missing pages in an old version get your site's 404 page and retired versions answer 404. For both, put nginx or Caddy in front with the rules above, proxying everything else to `clarusjs serve`.

### Under a base path

For a site at `example.com/my-lib/`, build with the base and pass the same base to `snapshot` and `fetch`, so archives land at `/my-lib/v1/`:

::: code-group sdk
```sh [pnpm]
pnpm exec clarusjs-docs-versions snapshot --missing --upload --base /my-lib/
pnpm exec vite build --base /my-lib/ && pnpm exec clarusjs-docs-versions fetch --base /my-lib/
```
```sh [npm]
npx clarusjs-docs-versions snapshot --missing --upload --base /my-lib/
npx vite build --base /my-lib/ && npx clarusjs-docs-versions fetch --base /my-lib/
```
:::

In the server configs above, the base goes in front of every path: in the matchers and in the destinations. For nginx:

```nginx [nginx.conf]
location ~ ^/my-lib/(?<version>v\d+(?:\.\d+)?)/ {
  try_files $uri $uri/index.html =404;
  error_page 404 /my-lib/$version/404.html;
}
rewrite ^/my-lib/v0\.18/(.*)$ /my-lib/$1 permanent;
```

The same for Caddy (`~^/my-lib/(v\d+…)/ "/my-lib/${1}/404.html"`, `redir … /my-lib/{re.retired.1}`) and Apache (`m#^/my-lib/v0\.19/#`, `ErrorDocument 404 /my-lib/v0.19/404.html`, `RedirectMatch 301 ^/my-lib/v0\.18/(.*)$ /my-lib/$1`).

## Keeping archives elsewhere

By default archives are attached to your GitHub releases, where anyone can download them without a token. To keep them somewhere else (an S3 or R2 bucket, another server), upload `.versions/docs-v<version>.tar.gz` after `snapshot` (without `--upload`) and set `download` to where they are:

```json [versions.json]
{ "download": "https://archives.example.com/docs/{tag}/{asset}" }
```

`{tag}` is the release tag (URL-encoded) and `{asset}` the file name, `docs-v1.tar.gz`.

## Limits

- **Static pages only.** An archive holds the built files, so an old version's [server routes](/guide/rendering-modes) don't run: their pages answer 404 there.
- **Search covers the live docs.** Each archive keeps its own search index, from when it was built.
- **An archive shows its own release's theme**, as it looked then. The banner is the only thing added to it.
- **A page of your own with a `/v1/` or `/v0.19/` segment** in its path (`/guide/v2/migrating`) loads in full instead of swapping: the script that sends readers between versions takes it for one. Nothing breaks; it's only slower.

## Troubleshooting

- **"links leave /v1/":** that release's docs don't build under a base. Set `from` later, or archive a patch release that fixes them.
- **`fetch` fails with a 404 for an archive:** it isn't where `download` points (or wasn't uploaded). Check the release's assets: `gh release view v1.4.2`.
- **No version menu:** `versions` must be set both in `themeDocs()` and in the theme config (`import versions from 'virtual:theme-docs/versions'`).
- **Moving to an old version shows a broken page:** the page has no navigation script. Pages built with the theme have it; check that the theme config's `versions` is set.

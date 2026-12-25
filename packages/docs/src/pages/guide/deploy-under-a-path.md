---
title: "Deploying under a path"
group: "Build & deploy"
order: 4
description: "Recipes for a site that isn't at its domain's root: a GitHub Pages project site end to end, assets from a CDN, and a route named like the base."
---

# Deploying under a path

<p class="td-lead">Recipes for a site that isn't at the root of its domain. The rules are in <a href="/guide/deploy#a-site-under-a-path">A site under a path</a>: set Vite's <code>base</code>, write links as if the site were at the root, and use <code>withBase()</code> for URLs built in code.</p>

## A GitHub Pages project site

A site for the repository `my-lib`, published at `https://<you>.github.io/my-lib/` from every push to `main`.

**1. The base**, the repository's name between slashes:

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'

export default defineConfig({
  base: '/my-lib/',
  plugins: [clarusjs()],
})
```

**2. Links as if the site were at the root.** In templates and Markdown, `href="/guide"`, `src="/logo.svg"` and `[href]="link"` get the base when the page is built: the page has `/my-lib/guide`. So do `action`, `poster` and each image in a `srcset`:

```html
<img src="/logo.svg" srcset="/logo.svg 1x, /logo.svg 2x" alt="clarusjs" width="40" height="40">
```

<img class="base-srcset" src="/logo.svg" srcset="/logo.svg 1x, /logo.svg 2x" alt="clarusjs" width="40" height="40">

**3. URLs built in code go through `withBase()`.** A `fetch()` URL is only a string to the compiler, so the island adds the base itself. This one loads a file from `public/` (`public/recipes/changelog.json`):

<<< @/src/components/base-fetch.tscl [base-fetch.tscl]

<base-fetch />

On this site the URL above is `/recipes/changelog.json`; built with `--base /my-lib/`, the same code fetches `/my-lib/recipes/changelog.json`. This site's tests build it both ways.

**4. The workflow.** In the repository's settings, under Pages, pick **GitHub Actions** as the source, then add:

```yaml [.github/workflows/pages.yml]
name: Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4 # pnpm's version: "packageManager" in package.json
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm vite build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist/client
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

- **pnpm's version:** `pnpm/action-setup` reads it from `packageManager` in `package.json` (`"packageManager": "pnpm@10.0.0"`) and fails when there's none. Without that field, give the version in the step: `with: { version: 10 }`.
- **Why `dist/client`:** it's the whole static site, `404.html` included, which GitHub Pages sends for unknown paths. Pages runs no code, so the site's routes must all be static (no [server routes](/guide/rendering-modes) or endpoints).
- **`.nojekyll` is in `dist/client` already:** the build writes it (empty) so Jekyll, which GitHub Pages runs for a site deployed from a branch, keeps files starting with `_` such as `__data.json`. With `actions/deploy-pages`, as above, Jekyll doesn't run and the file does nothing. One you put in `public/` is kept, not written over.
- **`_headers` and `_redirects` are ignored there:** GitHub Pages reads neither. Each redirect still works, through the page the build writes at its old path.
- **Variants:** with a custom domain (`docs.my-lib.dev`), the site is at its domain's root again: remove `base` (or set `'/'`) and add `public/CNAME` with the domain. For a user or organisation site (`<you>.github.io`, from the repository of that name), there's no base either. To try the base locally, `vite build --base /my-lib/ && vite preview --base /my-lib/`.

## Assets from a CDN

Pages from your host, and the JavaScript, CSS and images from a CDN in front of a bucket.

```ts [vite.config.ts]
export default defineConfig({
  base: 'https://cdn.example.com/my-site/',
  plugins: [clarusjs()],
})
```

- **What changes:** Vite's assets (`/assets/…`, and `public/` files referred to from CSS) are written as `https://cdn.example.com/my-site/…`. Pages stay at the site's root, so page links stay as written, `withBase('/x')` is `/x`, and the link checker checks links there.
- **What to upload:** `dist/client` to the site's host, and `dist/client/assets` to the bucket under `my-site/assets/`. Upload the assets first, so a new page never refers to a file the CDN doesn't have yet.
- **CORS:** the islands' scripts are modules, which browsers fetch with CORS, so the CDN must send `Access-Control-Allow-Origin` (your site's origin, or `*`).
- **Variants:** for a site under a path *and* a CDN, keep the path in the site's links by hand (`withBase()` doesn't know it): a CDN base replaces the path base, it doesn't add to it.

## A route named like the base

The base is `/docs/` and the site also has a page `/docs` (`src/pages/docs.tscl`). The build warns. A link to that page is written `href="/docs"`, which is already the base, so it's left as it is and leads to the site's home page, not to the page (`/docs/docs`). Links to anything under the route, `/docs/install`, go wrong the same way.

Rename one of them:

- **the route:** `src/pages/manual.tscl` instead of `docs.tscl`, plus a [redirect](/guide/routing) from the old path if it was published;
- **or the base:** `base: '/my-lib-docs/'`, if the URL is yours to choose.

- **Why not escape it:** writing `/docs/docs/install` by hand works until the base changes, and `href()` and `navigate()` would still read the first `/docs` as the base.
- **Variants:** the whole base counts: with base `/my-lib/docs/`, routes `/docs` and `/my-lib` are fine; only a route at `/my-lib/docs` or under it can't be told apart.

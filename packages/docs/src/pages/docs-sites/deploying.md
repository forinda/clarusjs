---
title: "Deploying a docs site"
group: "Deploying"
order: 1
description: "Deploy a docs site: build to static files, pick a host, set a base path, and add archived versions to the build."
---

# Deploying a docs site

<p class="td-lead">A docs site builds to static files in <code>dist/client</code>: upload that folder to any static host.</p>

## Build

<pm [commands]="['run build']" />

`vite build` renders every page to HTML, writes the search index, checks every link, and puts it all in `dist/client`. Look at it with `vite preview` before uploading.

A docs site made only of Markdown pages needs no server: no server routes, so no adapter. Every host in the [deploy guide](/guide/deploy) serves it, and most need only two settings:

| Setting | Value |
|---|---|
| Build command | `npm run build` (or your package manager's) |
| Output directory | `dist/client` |

## Hosts

- **Netlify and Cloudflare Pages:** connect the repository and set the two settings above. Both read the `_headers` and `_redirects` files the build writes. See [Netlify](/guide/deploy#netlify) and [Cloudflare](/guide/deploy#cloudflare). That holds for a site at its domain's root; [under a path](#under-a-path) is different on both.
- **Vercel:** install `@clarusjs/deploy` and add [`vercel()`](/guide/deploy#vercel) to `plugins`, next to `clarusjs()`. The build then writes Vercel's own output (`.vercel/output`), with your headers and redirects as its routes; Vercel doesn't read `_headers` or `_redirects`.
- **GitHub Pages:** build in a workflow and upload `dist/client`. A project site lives under a path (`user.github.io/my-lib/`): build with that base (below).
- **Your own server** (nginx, Caddy, Apache): serve `dist/client` with clean URLs and `404.html` for unknown paths. [Any static host](/guide/deploy#any-static-host) has the configs.

## Under a path

For docs at `example.com/docs/` or a GitHub Pages project site, build with Vite's `base`:

```sh
npx vite build --base /my-lib/
```

Links in your pages are written from the site's root (`/guide/install`); the build adds the base to every one. See [Deploying under a path](/guide/deploy-under-a-path).

Both hosts serve `dist/client` at the site's root, not under the base:

- **Cloudflare:** add [`cloudflare()`](/guide/deploy#cloudflare) to `plugins`. Under a base the build writes a worker even for a static site: it takes the base's requests and serves the files without it. The worker runs clarusjs's server, so turn on the `nodejs_compat` compatibility flag. On Workers, also list the base in `run_worker_first` (`["/my-lib", "/my-lib/*"]`).
- **Netlify:** add [`netlify()`](/guide/deploy#netlify) to `plugins`. Under a base it adds a rewrite to the end of `_redirects` that serves the base's paths from the folder's root, and puts its function's paths under the base.

## With archived versions

If you keep [versioned docs](./versioned-docs.md), add the archives to the build before uploading:

```sh
npm run build && npx clarusjs-docs-versions fetch
```

Use that as the host's build command. [Hosting](./versioned-docs.md#hosting) lists what each host needs for versions.

## Before going live

- **The site's address:** set `site: { url: 'https://docs.example.com' }` in `clarusjs()` for canonical links, social cards and the sitemap ([Head tags and SEO](./head-and-seo.md)).
- **Broken links fail the build**, so a green build has none. Anchors that don't exist are warnings: `links: { strict: true }` makes them fail too ([Links](./links.md)).
- **[llms.txt](./llms-txt.md)** for AI tools, if you want it.

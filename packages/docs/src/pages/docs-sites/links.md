---
title: "Links"
group: "Writing"
order: 8
description: "Links between Markdown pages, by file or by route; anchors; checked at build time; and redirects for pages that moved."
---

# Links

<p class="td-lead">Links between pages are checked when the site builds: a link to a page or anchor that doesn't exist is reported, with the closest match.</p>

## Between pages

Link to another page by its file, relative to the page you're writing: `[Setup](./getting-started.md)` or `[Intro](./what-is-clarusjs.md#when-to-use-it)`. The link becomes the page's route, so it survives moving a page together with the pages it links to, and your editor can follow it.

Or link by route, from the site's root: `[Setup](/guide/getting-started)`. Under a [base path](./deploying.md#under-a-path), the build adds the base to every root link.

## Anchors

Every heading gets an id from its text: `## Code groups` is `#code-groups`. Link to it from the same page with `[groups](#code-groups)`, or from another with `/guide/x#code-groups`. "On this page" lists a page's `##` and `###` headings.

### Choosing an id {#heading-ids}

End a heading with `{#id}` to choose its id: `## Install it {#setup}` is `#setup`, and keeps it when you reword the heading. The `{#id}` isn't shown, in the heading, "On this page" or search. The id is used as written, and holds letters, digits, `_`, `.`, `:` and `-` (a heading with anything else there keeps the `{…}` as text and gets an id from its text). Only a `{#id}` at the very end counts, never one in `` `code` ``, and an id already on the page gets a number like any other (`setup-1`).

## Checked at build time

Every build checks links once all pages are written, each problem with its file, line and a "did you mean" suggestion:

```text
clarusjs: broken links:
  src/pages/guide/install.md:12: no page at /guide/instal (did you mean /guide/install?)
```

- **A link to a page or file that doesn't exist** fails the build.
- **A link to an `#anchor`** the target page doesn't have is a warning.
- **A same-site link outside the [base](./deploying.md#under-a-path)** is a warning.

Set each level, or make warnings fail the build too, with the plugin's [`links`](/reference/vite-plugin#links) option:

```ts [vite.config.ts]
clarusjs({ links: { anchors: 'error', strict: true } })
```

`links.ignore` leaves paths another build serves unchecked. The docs theme does this for your [archived versions](./versioned-docs.md) on its own.

## Pages that moved

When a page moves, keep its old address working with `redirects`: the build writes a page at the old path that sends readers on, plus `_redirects` lines, a real 301 on Netlify and Cloudflare Pages:

```ts [vite.config.ts]
clarusjs({ redirects: { '/guide/setup': '/guide/getting-started' } })
```

Links to the old path still pass the link check. On Netlify and Cloudflare Pages the 301 keeps the URL's `#anchor` (if that section moved to another page too, readers land at the top of the new one). Elsewhere the forwarding page sends readers to the new page without the `#anchor`. See [Routing](/guide/routing#redirects) for more.

---
title: "Markdown pages"
group: "Writing"
order: 1
description: "Write pages in Markdown with @clarusjs/content: a page, its frontmatter and layout, headings, text and anchors."
head:
  - [meta, { name: keywords, content: "clarusjs, markdown, static site" }]
---

<moved-sections />

# Markdown pages

<p class="td-lead">Any <code>.md</code> file under <code>src/pages</code> is a page: its Markdown becomes static HTML inside your layout, at build time.</p>

## A page

```md
---
title: Getting started
description: Install clarusjs and write your first page.
---

# Getting started

Write **Markdown** as usual.
```

`title` (or the first `#` heading) and `description` go to the layout, with the page's route as `path`. Set `layout:` in the frontmatter to use another layout, or `layout: false` for none at all (not even the [folder layouts](/guide/layouts#folder-layouts) that otherwise wrap it).

`steps: true` (for lessons) wraps each `##` heading and what follows it, up to the next one, in a `<section class="step" aria-labelledby="…">`. The page is still a plain page; a layout can show one step at a time (see [Docs theme](/docs-sites/lessons#lessons)).

## Headings and text

- Every heading gets an `id` and an anchor link, so `#install` links straight to it. [Choose the id](./links.md#heading-ids) with `{#id}` at the end of the heading.
- Markdown is static: `{{ value }}` and `@if` in your prose are shown as written, never run as template code.

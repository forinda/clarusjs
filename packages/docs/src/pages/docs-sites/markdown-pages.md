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

With the docs theme, a page's frontmatter turns parts of its page off {since=0.17.0}: `toc: false` leaves out "On this page", `prev: false` and `next: false` a side of the pager, `editLink: false` the edit link, and `lastUpdated: false` the date. `wide: true` gives the page the width beside the sidebar instead of the reading column. Your layout passes `frontmatter` on to the theme's, as in the [Quick start](/docs-sites/quick-start#3-the-layout).

```md
---
title: Changelog
toc: false
prev: false
next: false
---
```

`steps: true` (for lessons) wraps each `##` heading and what follows it, up to the next one, in a `<section class="step" aria-labelledby="…">`. The page is still a plain page; a layout can show one step at a time (see [Docs theme](/docs-sites/lessons#lessons)).

## Headings and text

- Every heading gets an `id` and an anchor link, so `#install` links straight to it. [Choose the id](./links.md#heading-ids) with `{#id}` at the end of the heading.
- Markdown is static: `{{ value }}` and `@if` in your prose are shown as written, never run as template code.

## Beyond CommonMark

Besides GitHub's tables, alerts and autolinks:

- **Task lists** {since=0.17.0}. `- [ ]` and `- [x]` at the start of a list item become a checkbox, ticked or not, that readers can't change, labelled by the item's text for screen readers:

  - [x] Write the page
  - [ ] Ask for a review

  The list gets the class `contains-task-list` and each item `task-list-item`, as on GitHub. A [quiz](./quizzes.md) keeps its own reading of the same list.
- **Highlights** {since=0.17.0}. `==text==` marks ==a passage== with `<mark>`.
- **Definition lists** {since=0.17.0}. A term on its own line, then each definition on a line starting with `: `:

  ```md
  Island
  : A component that runs in the browser.
  ```
- **Footnotes** {since=0.17.0}. `[^1]` in the text, and `[^1]: …` anywhere on the page for the note[^notes]. The notes are listed at the end of the page, each with a link back to where it was referenced. Name the list and those links in another language with `markdown({ titles: { footnotes, footnoteBack } })`.

### Plugins of your own {since=0.17.0}

Syntax this package doesn't have comes from markdown-it plugins you install in your site and pass in `use`, each a plugin or `[plugin, ...options]`. They run after the built-in ones, so one can also change what a built-in renders. What they render is static HTML, escaped like the rest of the page: `{{` and `@` in it stay text.

Math, for example, with [markdown-it-texmath](https://github.com/goessner/markdown-it-texmath) and [Temml](https://temml.org), which turn LaTeX into [MathML](https://developer.mozilla.org/en-US/docs/Web/MathML) when the site is built. Browsers display MathML themselves, so a page with formulas ships no script or fonts for them, and for most formulas no stylesheet. A few notations need Temml's CSS (`temml/dist/Temml-Local.css`): Chromium, for one, draws no strike for `\cancel` without it.

```ts [vite.config.ts]
import markdown from '@clarusjs/content'
import texmath from 'markdown-it-texmath'
import temml from 'temml'

clarusjs({ sources: [markdown({ use: [[texmath, { engine: temml, delimiters: 'dollars' }]] })] })
```

Then `$…$` is a formula in the text, such as $e^{i\pi} + 1 = 0$, and `$$…$$` on lines of its own is one shown as a block:

$$
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
$$

Screen readers read MathML as maths. A `$` that isn't a formula (a price) needs a backslash before it: `\$5`.

[^notes]: Like this one. A note's label can be a word as well as a number; the notes are numbered in the order they're first referenced.

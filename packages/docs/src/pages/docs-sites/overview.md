---
title: "Overview"
group: "Getting started"
order: 1
description: "A documentation site from Markdown files with clarusjs: what you get, the three packages, and where to start."
---

# Docs sites

<p class="td-lead">Write your docs in Markdown and get a fast documentation site: static HTML for every page, a sidebar from your folders, search, versions, and islands only where a page needs one. This site is built that way.</p>

## What you get

- **Pages from Markdown.** Every `.md` file under `src/pages` is a page, rendered to HTML when the site builds. Frontmatter sets its title, description, sidebar group and order.
- **A docs layout.** Header, sidebar, the page and "On this page", light and dark modes, at every width from a phone up, accessible by keyboard and screen reader.
- **Writing tools.** Highlighted code with tabs and titles, callouts, diagrams, snippets from your source files, and your own components inside Markdown.
- **Checked links.** A link to a page that doesn't exist fails the build, and one to a missing anchor is a warning (an error with `links: { strict: true }`), each with the closest match suggested.
- **Search** in the browser, from an index written at build time: no service to run.
- **Versions.** Each release's docs kept online at its own path, with a version menu.
- **No JavaScript by default.** A page ships JavaScript only for the parts that need it: a copy button, the search dialog, a demo.

## The packages

| Package | What it does |
|---|---|
| `clarusjs` | The framework: pages, layouts, components, the build |
| `@clarusjs/content` | Markdown pages: `.md` files as pages, with code highlighting, containers, diagrams and includes |
| `@clarusjs/theme-docs` | The docs layout, sidebar, search and version menu |

`@clarusjs/content` runs only at build time: the Markdown parser never reaches the browser.

## Where to start

1. [Quick start](./quick-start.md): an empty folder to a running docs site.
2. [Project structure](./project-structure.md): which file does what.
3. [Markdown pages](./markdown-pages.md), then the rest of **Writing**, as you need it.
4. [Deploying](./deploying.md) when it's ready.

Already have a clarusjs site? Add Markdown pages to it with [the content package](./markdown-pages.md), and the [docs theme](/docs-sites/docs-theme) if you want its layout.

---
title: "Docs site structure"
group: "Getting started"
order: 3
description: "The files of a clarusjs docs site and what each does: pages, layouts, components, settings, public files and versions.json."
---

# Docs site structure

<p class="td-lead">A docs site is a clarusjs site whose pages are mostly Markdown. Everything has a place.</p>

```text
my-docs/
├── src/
│   ├── pages/                  every file is a page
│   │   ├── index.md            /
│   │   ├── guide/              the Guide section (src/pages/<section key>/)
│   │   │   ├── introduction.md /guide/introduction
│   │   │   └── install.md      /guide/install
│   │   └── reference/
│   │       └── config.md       /reference/config
│   ├── layouts/
│   │   └── docs.tscl           wraps the theme's layout (the `layout` of markdown())
│   ├── components/             .tscl components, used by tag in Markdown
│   ├── theme.config.ts         the theme's settings: brand, sections, links
│   └── env.d.ts                types for virtual:theme-docs/pages
├── public/                     copied as is: logo.svg, og.png, favicon
├── vite.config.ts              themeDocs() and clarusjs({ sources: [markdown()] })
├── versions.json               versioned docs (optional)
└── package.json
```

- **`src/pages/`:** a page's file decides its URL: `guide/install.md` is `/guide/install`, `index.md` is its folder's root. Folders under it are the theme's sections; frontmatter `group` and `order` place a page in its section's sidebar ([Sidebar and navigation](./sidebar.md)). Files and folders starting with `_` aren't pages: use them for [includes](./snippets.md).
- **`src/layouts/docs.tscl`:** every Markdown page renders inside it ([Quick start](./quick-start.md#3-the-layout)). A page can pick another with frontmatter `layout:`.
- **`src/components/`:** set `components: '/src/components'` in `markdown()` and every component there is usable by tag in Markdown, without an import ([Components in Markdown](./components.md)).
- **`src/theme.config.ts`:** the theme's [settings](/docs-sites/docs-theme#settings).
- **`public/`:** files served at the site's root, unchanged.
- **`versions.json`:** the archived versions of your docs, if you keep them ([Versioned docs](./versioned-docs.md)).
- **`.tscl` pages** sit beside Markdown ones in `src/pages/` when a page needs more than Markdown: a home page, a playground.

The general layout of a clarusjs project is in [Project structure](/guide/project-structure).

---
title: "Quick start"
group: "Getting started"
order: 2
description: "From an empty folder to a running docs site: install, configure Vite, a layout, the sidebar, and a first page."
---

# Quick start

<p class="td-lead">A handful of files make a docs site: the Vite config, a layout, the theme's settings, a type reference, and your pages.</p>

## 1. Install

<pm [commands]="['init', 'add -D vite clarusjs @clarusjs/content @clarusjs/theme-docs']" />

Upgrade the three together: each release of the theme needs the clarusjs of its time (its peer dependency), and `@clarusjs/content` follows clarusjs too. What changed in the theme is in its `CHANGELOG.md`, in the package {since=0.17.0}; read it before upgrading a site that replaces the theme's parts or fills its slots.

In `package.json`, make it an ES module project and add the scripts:

```json [package.json]
{
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  }
}
```

## 2. The Vite config

`themeDocs()` reads your pages for the sidebar and search; `clarusjs()` builds the site, with Markdown pages from `@clarusjs/content`, each in your layout:

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import markdown from '@clarusjs/content'
import { themeDocs } from '@clarusjs/theme-docs/vite.js'

export default defineConfig({
  plugins: [
    themeDocs(),
    clarusjs({ sources: [markdown({ layout: '/src/layouts/docs.tscl' })] }),
  ],
})
```

## 3. The layout

Your layout wraps the theme's, passing it your settings and each page's title, description, headings and frontmatter:

```tscl [src/layouts/docs.tscl]
@import docsTheme from '@clarusjs/theme-docs/layout.tscl'
<script lang="ts">
  import type { Heading } from '@clarusjs/theme-docs/nav.ts'
  import { config } from '../theme.config.ts'
  const props = defProps<{
    title: string
    path?: string
    description?: string
    headings?: Heading[]
    frontmatter?: Record<string, unknown>
  }>(() => ({ path: '/', description: '', headings: [], frontmatter: {} }))
</script>

<docs-theme [config]="config" [title]="props.title" [path]="props.path" [description]="props.description" [headings]="props.headings" [frontmatter]="props.frontmatter"><slot /></docs-theme>
```

## 4. The settings

The brand in the header, and the sections in the sidebar. `pagesNav` fills each section from its folder, `src/pages/<key>/`, using each page's frontmatter `group` and `order`:

```ts [src/theme.config.ts]
import { pagesNav, type ThemeConfig } from '@clarusjs/theme-docs/nav.ts'
import pages from 'virtual:theme-docs/pages'

export const config: ThemeConfig = {
  brand: { text: 'acme' },
  sections: pagesNav([
    { key: 'guide', title: 'Guide', href: '/guide/introduction', groups: [{ title: 'Basics', items: [] }] },
  ], pages),
  search: true,
}
```

`virtual:theme-docs/pages` comes from `themeDocs()`. Tell TypeScript about it:

```ts [src/env.d.ts]
/// <reference types="vite/client" />
/// <reference types="@clarusjs/theme-docs/pages.d.ts" />
```

## 5. Pages

A home page (the header's brand links to it):

```md [src/pages/index.md]
# acme

The docs for acme. Start with the [introduction](/guide/introduction).
```

And the first page of the Guide:

```md [src/pages/guide/introduction.md]
---
title: Introduction
group: Basics
order: 1
---

# Introduction

Welcome to the **acme** docs.
```

And a page for addresses that don't exist. The build writes it to `404.html`, which static hosts send for unknown paths (without it, they show their own):

```md [src/pages/404.md]
---
title: Page not found
---

# Page not found

There is no page at this address. Go to the [home page](/).
```

## Run it

<pm [commands]="['run dev']" />

Open the address Vite prints: the home page, and its link to `/guide/introduction`, in the sidebar's Basics group, with search in the header. Add pages to `src/pages/guide/` and they join the sidebar.

`build` writes the site to `dist/client`, and `preview` serves that folder as a host would.

## Next

- [Project structure](./project-structure.md): where everything goes as the site grows.
- [Markdown pages](./markdown-pages.md) and [Code blocks](./code-blocks.md): what you can write.
- [Docs theme](/docs-sites/docs-theme): every setting: social links, edit links, a footer.
- [Deploying](./deploying.md).

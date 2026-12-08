---
title: "Docs theme"
group: "Theme"
order: 1
description: "Build a documentation site with @clarusjs/theme-docs: install it, wrap its layout, and its settings."
---

<moved-sections />

# Docs theme

<p class="lead">This site's look is a package, <code>@clarusjs/theme-docs</code>: a layout with a header, a sidebar, the content and "On this page", light and dark modes, copy buttons and callouts.</p>

## Use it

```sh
pnpm add -D @clarusjs/theme-docs
```

Wrap the theme's layout in your own, with your settings:

```tscl
{{-- src/layouts/docs.tscl --}}
@import theme from '@clarusjs/theme-docs/layout.tscl'
<script lang="ts">
  import type { Heading } from '@clarusjs/theme-docs/nav.ts'
  import { config } from '../theme.config.ts'
  const { title, path = '/', description = '', headings = [] } = defProps<{
    title: string
    path?: string
    description?: string
    headings?: Heading[]
  }>()
</script>

<theme [config]="config" [title]="title" [path]="path" [description]="description" [headings]="headings"><slot /></theme>
```

With [Markdown pages](/docs-sites/markdown-pages), point `layout` at this file: each page's title, description and headings are passed along.

## Settings

```ts
// src/theme.config.ts
import type { ThemeConfig } from '@clarusjs/theme-docs/nav.ts'

export const config: ThemeConfig = {
  brand: { text: 'acme', accent: '.dev', logo: '/logo.svg' },
  siteUrl: 'https://acme.dev', // structured data (JSON-LD) per page
  sections: [
    { key: 'guide', title: 'Guide', href: '/guide/start', groups: [
      { title: 'Basics', items: [{ title: 'Start', href: '/guide/start' }] },
    ] },
  ],
  social: [
    { label: 'GitHub', href: 'https://github.com/acme/acme', icon: 'github' },
    { label: 'npm', href: 'https://www.npmjs.com/package/acme', icon: 'npm' },
  ],
  editLink: 'https://github.com/acme/acme/edit/main/src/pages/:file', // see below
  footer: 'MIT licensed.',
  codeGroups: 'scroll', // ::: code-group tabs on one row that scrolls; 'wrap' (the default) wraps them
}
```

`codeGroups: 'scroll'` suits a site whose groups hold many files: the tabs stay on one row and the code doesn't move down. A group's own `:wrap` or `:scroll` wins ([Many tabs, one row](/docs-sites/code-blocks#many-tabs-one-row)).

A page belongs to the section whose sidebar lists it: the section is marked in the header, its groups fill the sidebar, and previous/next follow its order. Pages in no section, like a home page, get the header and footer only.

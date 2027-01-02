# @clarusjs/theme-docs

A docs theme for [clarusjs](https://clarusjs.com). It gives every page:
- a **header**: brand, section links, social icons, a ⋯ overflow menu and a theme toggle;
- a **sidebar**, listed in `config` or generated from `src/pages` (`themeDocs()` Vite plugin + `pagesNav`): a drawer on small screens, with no JavaScript;
- the **content**, with a crumb, an edit link and previous/next links;
- **On this page**: a column on wide screens, a collapsible box on narrow ones.

It also has search (a build-time index split into small files, and a Ctrl/⌘K dialog), light and dark modes without a flash, copy buttons and callouts.

```sh
pnpm add -D @clarusjs/theme-docs
```

```tscl
{{-- src/layouts/docs.tscl --}}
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

A Markdown page passes its layout `headings`, for On this page, and its `frontmatter`, where `toc`, `prev`, `next`, `editLink` or `lastUpdated: false` leaves that part out of the page and `wide: true` widens it.

Customize through `config`, slots (`sidebar-top`, `sidebar-bottom`, `content-top`, `content-bottom`, `footer`) and CSS custom properties. See the [docs theme guide](https://clarusjs.com/guide/docs-theme).

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).

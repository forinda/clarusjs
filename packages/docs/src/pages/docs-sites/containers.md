---
title: "Containers and alerts"
group: "Writing"
order: 5
description: "::: tip blocks and GitHub-style > [!NOTE] alerts, rendered by a component of your own."
---

# Containers and alerts

<p class="td-lead">Callouts for tips, warnings and notes, written as <code>:::</code> containers or GitHub-style alerts.</p>

`::: tip`, `::: info`, `::: warning` and `::: danger` blocks, with an optional title, and `::: details` (a native `<details>`):

```md
::: warning Before you upgrade
Read the changelog.
:::

::: details Show the long version
Hidden until opened.
:::
```

GitHub alerts work too: `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]` and `> [!CAUTION]`.

Text after the marker is the block's title {since=0.19.0}: `> [!TIP] Before you start`. Without it, the title is the alert's name.

By default these are plain HTML (`<div class="custom-block tip">`). Pass `container: { tag, from }` to render them through your own component instead, with a custom title in its `title` slot. This site renders them as its callouts:

```ts
markdown({ container: { tag: 'callout', from: '@clarusjs/theme-docs/callout.tscl' } })
```

::: warning A title from the Markdown
This block was written as `::: warning A title from the Markdown`.
:::

> [!TIP]
> This page is written in Markdown, and this tip is a GitHub alert.

## Steps and file trees {since=0.19.0}

`::: steps` around a numbered list shows it as steps, and `::: file-tree` around a bulleted list shows it as files and folders (an item with a list of its own is a folder; the tree is named "Files", or the title you give it). Both are plain HTML the docs theme styles, with no JavaScript, and never go through your `container` component:

````md
::: steps
1. Install the theme.
2. Add `themeDocs()` to `vite.config.ts`.
3. Write your first page.
:::

::: file-tree
- src/
  - pages/
    - index.md
- vite.config.ts
:::
````

::: steps
1. Install the theme.
2. Add `themeDocs()` to `vite.config.ts`.
3. Write your first page.
:::

::: file-tree
- src/
  - pages/
    - index.md
- vite.config.ts
:::

::: details What does a container compile to?
A `<callout>` with a `type`, and the title in its `title` slot. Containers nest with a longer fence (`::::` around `:::`).
:::

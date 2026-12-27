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

::: details What does a container compile to?
A `<callout>` with a `type`, and the title in its `title` slot. Containers nest with a longer fence (`::::` around `:::`).
:::

---
title: "Components in Markdown"
group: "Writing"
order: 4
description: "Use .tscl components inside Markdown pages: by tag, with props, slots and islands."
---

# Components in Markdown

<p class="td-lead">A Markdown page can use any component, static or an island, by its tag.</p>

Import components at the top, then use them like HTML. Leave blank lines around Markdown inside a component:

```md
@import docsCallout from '@clarusjs/theme-docs/callout.tscl'

<docs-callout [type]="'tip'">

Markdown **inside** a component.

</docs-callout>
```

Components in your own folders don't need the import. Name the folders in `markdown()`, and a tag that names a file there is imported for you:

```ts
markdown({ layout: '/src/layouts/docs.tscl', components: '/src/components' }) // or several: ['/src/components', '/src/ui']
```

- `<counter />` imports `counter.tscl`, and `<todo-summary />` imports `todo-summary.tscl`. The first folder that has the file wins.
- An explicit `@import` wins over a folder.
- HTML's own elements are never taken for components, and tags inside code stay text.
- A camelCase tag that matches no file fails the build, naming the page and the tag. No HTML element has capitals, so it's a typo or a missing component. An unknown tag with a dash is left alone: it can be a custom element.

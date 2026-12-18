---
title: "Frontmatter schemas"
group: "Writing"
order: 2
description: "Check every page's frontmatter against a schema at build time, with errors at the page and line."
---

# Frontmatter schemas

<p class="td-lead">A schema says which frontmatter fields a page must have, and of what type: a page that doesn't match fails the build, naming the file.</p>

Validate frontmatter with any [Standard Schema](https://standardschema.dev) library (Zod, Valibot, ArkType…): one schema for every page, or one per folder under `src/pages`:

```ts
import * as v from 'valibot'

const Post = v.object({ title: v.string(), date: v.pipe(v.string(), v.isoDate()), draft: v.optional(v.boolean(), false) })

markdown({ schema: { 'blog/**': Post } }) // ** any depth, * one folder; the first matching glob wins
```

A page that doesn't match fails the build (and shows in development) with the file and each problem: `src/pages/blog/x.md: frontmatter.date: Invalid date`. The schema's output, with its defaults and coercions, is what the page gets. Schemas must validate synchronously, as most do. `@clarusjs/content` depends on no schema library, only the Standard Schema interface; this site's guide pages are checked by a small hand-written one, `src/schemas.ts`.
